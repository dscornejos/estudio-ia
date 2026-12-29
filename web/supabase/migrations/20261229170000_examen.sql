-- Camino al examen: cuánto tiempo y qué días tiene el estudiante, cómo va cada tema al empezar el día y
-- qué pasó en el examen. El camino no se guarda: se calcula cada día (web/lib/study/exam/), y por eso se
-- reacomoda solo si hay atraso. Diseño: design_docs/camino_examen.md.
-- Reversión: supabase/rollbacks/20261229170000_examen.down.sql

-- ---------------------------------------------------------------------------
-- 1. Tiempo disponible, por curso. exam_since: desde cuándo se prepara este examen (lo pone la base).
-- ---------------------------------------------------------------------------
alter table public.courses
  add column exam_minutes smallint not null default 45 check (exam_minutes between 10 and 480),
  add column exam_days    smallint[] not null default '{1,2,3,4,5,6,7}'  -- 1 = lunes … 7 = domingo
    check (cardinality(exam_days) between 1 and 7 and exam_days <@ '{1,2,3,4,5,6,7}'::smallint[]),
  add column exam_since   date;
grant update (exam_minutes, exam_days) on public.courses to authenticated;

create function public.set_exam_since() returns trigger
language plpgsql set search_path = '' as $$
declare v_today date := (now() at time zone 'America/Lima')::date;
begin
  if new.exam_date is null then
    new.exam_since := null;
  elsif tg_op = 'INSERT' or old.exam_date is null or old.exam_date < v_today
     or (new.exam_date <> old.exam_date and exists (
       select 1 from public.exam_results x where x.course_id = old.id and x.exam_date = old.exam_date)) then
    new.exam_since := v_today;  -- examen nuevo; si solo se movió la fecha, se conserva
  end if;
  return new;
end $$;
revoke all on function public.set_exam_since() from public, anon, authenticated;
create trigger courses_exam_since before insert or update of exam_date on public.courses
  for each row execute function public.set_exam_since();
update public.courses set exam_since = (now() at time zone 'America/Lima')::date where exam_date is not null;

-- ---------------------------------------------------------------------------
-- 2. Cierre de un examen. hard_topics guarda los nombres: los temas pueden borrarse o regenerarse.
-- ---------------------------------------------------------------------------
create table public.exam_results (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id   uuid not null references public.courses (id) on delete cascade,
  exam_date   date not null,
  feeling     text not null check (feeling in ('mejor', 'esperado', 'peor')),  -- frente a lo que esperaba
  score       numeric(6, 2) check (score >= 0),
  max_score   numeric(6, 2) check (max_score > 0),
  note        text not null default '' check (char_length(note) <= 1000),
  hard_topics text[] not null default '{}' check (cardinality(hard_topics) <= 100),
  created_at  timestamptz not null default now(),
  unique (course_id, exam_date),
  check ((score is null) = (max_score is null) and (score is null or score <= max_score))
);
create index exam_results_owner on public.exam_results (owner_id);
alter table public.exam_results enable row level security;
create policy exam_results_select_own on public.exam_results for select to authenticated using (owner_id = (select auth.uid()));
revoke all on public.exam_results from anon, authenticated;
grant select on public.exam_results to authenticated;  -- escribir: solo con close_exam()
grant select, insert, update, delete on public.exam_results to service_role;

-- Guarda (o corrige) cómo fue el examen y marca como flojos los temas que costaron: vuelven a salir más.
create function public.close_exam(p_course_id uuid, p_feeling text, p_score numeric default null, p_max numeric default null,
                                  p_note text default '', p_hard uuid[] default '{}')
returns public.exam_results
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_date date;
  v_hard uuid[];
  v_row public.exam_results;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  select c.exam_date into v_date from public.courses c where c.id = p_course_id and c.owner_id = v_owner;
  if not found then raise exception 'materia no encontrada' using errcode = 'EI404'; end if;
  if v_date is null or v_date > (now() at time zone 'America/Lima')::date
     or p_feeling is null or p_feeling not in ('mejor', 'esperado', 'peor')
     or (p_score is null) <> (p_max is null) or p_score < 0 or p_max <= 0 or p_score > p_max or p_max > 9999
     or char_length(coalesce(p_note, '')) > 1000 or cardinality(coalesce(p_hard, '{}')) > 100 then
    raise exception 'datos inválidos' using errcode = 'EI422';
  end if;
  select coalesce(array_agg(t.id), '{}') into v_hard from public.topics t
  where t.id = any (coalesce(p_hard, '{}')) and t.course_id = p_course_id and t.owner_id = v_owner;

  insert into public.exam_results (owner_id, course_id, exam_date, feeling, score, max_score, note, hard_topics)
  values (v_owner, p_course_id, v_date, p_feeling, p_score, p_max, btrim(coalesce(p_note, '')),
          (select coalesce(array_agg(t.name order by t.position, t.name), '{}') from public.topics t where t.id = any (v_hard)))
  on conflict (course_id, exam_date) do update
  set feeling = excluded.feeling, score = excluded.score, max_score = excluded.max_score, note = excluded.note,
      hard_topics = excluded.hard_topics
  returning * into v_row;
  insert into public.learner_topics (topic_id, owner_id, belief)
  select h, v_owner, 'flojo' from unnest(v_hard) h
  on conflict (topic_id) do update set belief = 'flojo', updated_at = now();
  return v_row;
end $$;
revoke all on function public.close_exam(uuid, text, numeric, numeric, text, uuid[]) from public, anon, authenticated;
grant execute on function public.close_exam(uuid, text, numeric, numeric, text, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Todo lo que necesita el camino, en una consulta. La fuerza de cada tema se mide igual que en
--    topic_strength, pero con lo respondido ANTES de hoy: así las tareas del día no cambian mientras se hacen.
--    sessions: días anteriores, desde exam_since, en que se trabajó el tema (3 ejercicios o una técnica).
--    done: hoy ya se trabajó. En temas con menos de 3 preguntas basta con responderlas todas.
-- ---------------------------------------------------------------------------
create function public.exam_state(p_course_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with k as (
    select c.id, c.exam_date, c.exam_minutes, c.exam_days, c.exam_since,
           (now() at time zone 'America/Lima')::date as today,
           (now() at time zone 'America/Lima')::date::timestamp at time zone 'America/Lima' as start,
           coalesce(c.exam_since, (now() at time zone 'America/Lima')::date)::timestamp at time zone 'America/Lima' as since
    from public.courses c where c.id = p_course_id and c.owner_id = (select auth.uid())
  ), item as (
    select i.id, i.topic_id, i.type, i.in_mock from public.study_items i, k where i.course_id = k.id and not i.blocked
  ), stock as (
    select topic_id, count(*) filter (where type = 'flashcard') as cards,
           count(*) filter (where type <> 'flashcard' and not in_mock) as questions
    from item where topic_id is not null group by topic_id
  ), answer as (
    select i.topic_id, a.study_item_id, a.attempt_id, a.score, a.answered_at, a.id
    from public.practice_answers a join item i on i.id = a.study_item_id
  ), signal as (
    (select distinct on (a.study_item_id) a.topic_id, a.score, a.answered_at as at
     from answer a, k where a.answered_at < k.start order by a.study_item_id, a.id desc)
    union all
    (select i.topic_id, r.score, r.at from item i cross join k cross join lateral (
       select case rv.grade when 1 then 0 when 2 then 0.5 when 3 then 0.9 else 1 end as score, rv.reviewed_at as at
       from public.reviews rv where rv.study_item_id = i.id and rv.reviewed_at < k.start
       order by rv.reviewed_at desc, rv.id desc limit 1) r
     where i.type = 'flashcard')
  ), strength as (
    select s.topic_id, round(avg(s.score), 3) as value, count(*) as answers
    from signal s
    left join public.learner_settings ls on ls.owner_id = (select auth.uid())
    left join public.learner_topics lt on lt.topic_id = s.topic_id
    where s.topic_id is not null and s.at > coalesce(ls.learn_since, '-infinity') and s.at > coalesce(lt.since, '-infinity')
    group by s.topic_id
  ), technique as (
    select t.topic_id, t.technique, (t.created_at at time zone 'America/Lima')::date as day
    from public.technique_sessions t, k where t.course_id = k.id and t.created_at >= k.since
  ), worked as (
    select a.topic_id, (a.answered_at at time zone 'America/Lima')::date as day
    from answer a cross join k left join stock s on s.topic_id = a.topic_id
    where a.answered_at >= k.since and a.topic_id is not null and a.attempt_id is null
    group by 1, 2 having count(distinct a.study_item_id) >= least(3, greatest(1, max(s.questions)))
    union select topic_id, day from technique where topic_id is not null
  ), session as (
    select w.topic_id, count(*) filter (where w.day < k.today) as before, bool_or(w.day = k.today) as today,
           bool_or(w.day = k.today - 1) as yesterday
    from worked w, k group by w.topic_id
  ), mock as (
    select distinct (m.submitted_at at time zone 'America/Lima')::date as day
    from public.mock_attempts m join public.mock_exams e on e.id = m.mock_exam_id, k
    where e.course_id = k.id and m.submitted_at >= k.since
      and exists (select 1 from jsonb_each_text(coalesce(m.answers, '{}'::jsonb)) x where btrim(x.value) <> '')
  ), active as (
    select day from mock union select day from technique
    union select (a.answered_at at time zone 'America/Lima')::date from answer a, k where a.answered_at >= greatest(k.since, k.start - interval '14 days')
    union select (r.reviewed_at at time zone 'America/Lima')::date
    from public.reviews r join item i on i.id = r.study_item_id, k
    where r.reviewed_at >= greatest(k.since, k.start - interval '14 days')
  )
  select jsonb_build_object(
    'exam_date', k.exam_date, 'minutes', k.exam_minutes, 'days', k.exam_days, 'since', k.exam_since,
    'closed', exists (select 1 from public.exam_results x where x.course_id = k.id and x.exam_date = k.exam_date),
    'questions', (select count(*) from item where type <> 'flashcard'),
    'topics', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.name, 'cards', coalesce(s.cards, 0), 'questions', coalesce(s.questions, 0),
        'answers', coalesce(g.answers, 0), 'measured', g.value, 'belief', b.belief,
        'sessions', coalesce(w.before, 0), 'done', coalesce(w.today, false), 'yesterday', coalesce(w.yesterday, false)) order by t.position, t.name, t.id), '[]'::jsonb)
      from public.topics t left join stock s on s.topic_id = t.id left join strength g on g.topic_id = t.id
      left join public.learner_topics b on b.topic_id = t.id left join session w on w.topic_id = t.id
      where t.course_id = k.id),
    'techniques_today', (select coalesce(jsonb_agg(distinct x.technique), '[]'::jsonb) from technique x where x.day = k.today),
    'mock_days', (select coalesce(jsonb_agg(m.day order by m.day), '[]'::jsonb) from mock m),
    'active_days', (select coalesce(jsonb_agg(a.day order by a.day), '[]'::jsonb) from active a))
  from k;
$$;
revoke all on function public.exam_state(uuid) from public, anon, authenticated;
grant execute on function public.exam_state(uuid) to authenticated;
