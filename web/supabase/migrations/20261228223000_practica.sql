-- Práctica: registro de respuestas, temas flojos, cuaderno de errores y simulacros armados con
-- preguntas ya generadas (sin gastar IA). Plan: planning/practica-v2.md.
-- No redefine funciones existentes: enqueue_practice() envuelve a enqueue_generation() y el registro de
-- un simulacro sale de un trigger, no de submit_attempt().
-- Reversión: supabase/rollbacks/20261228223000_practica.down.sql

-- ---------------------------------------------------------------------------
-- Cada respuesta a un ejercicio o pregunta de simulacro. score: 0 mal, 0.5 a medias, 1 bien.
-- ---------------------------------------------------------------------------
create table public.practice_answers (
  id            bigint generated always as identity primary key,
  owner_id      uuid not null references auth.users (id) on delete cascade,
  study_item_id uuid not null references public.study_items (id) on delete cascade,
  attempt_id    uuid references public.mock_attempts (id) on delete cascade,
  score         numeric(2, 1) not null check (score in (0, 0.5, 1)),
  answered_at   timestamptz not null default now(),
  unique (attempt_id, study_item_id)
);

create index practice_answers_owner_item on public.practice_answers (owner_id, study_item_id, id desc);
create index practice_answers_item on public.practice_answers (study_item_id);

alter table public.practice_answers enable row level security;
create policy practice_answers_select_own on public.practice_answers for select to authenticated using (owner_id = auth.uid());
revoke all on public.practice_answers from anon, authenticated;
grant select on public.practice_answers to authenticated;  -- escribir: solo con las funciones de abajo
grant select, insert, update, delete on public.practice_answers to service_role;

-- ---------------------------------------------------------------------------
-- Cuaderno de errores. Entra lo que no salió del todo bien; sale cuando se acierta dos veces después
-- del último fallo, con 2 días o más entre ambas (acertar dos veces seguidas en el momento no prueba nada).
-- ---------------------------------------------------------------------------
create view public.error_notebook with (security_invoker = true) as
  with fails as (
    select owner_id, study_item_id, max(id) as last_fail_id, count(*)::integer as fails, max(answered_at) as last_failed_at
    from public.practice_answers where score < 1
    group by owner_id, study_item_id
  ), hits as (
    select f.study_item_id, min(a.answered_at) as first_ok_at, max(a.answered_at) as last_ok_at
    from fails f join public.practice_answers a
      on a.study_item_id = f.study_item_id and a.owner_id = f.owner_id and a.id > f.last_fail_id
    group by f.study_item_id
  )
  select f.owner_id, i.course_id, f.study_item_id, i.topic_id, f.fails, f.last_failed_at,
         h.first_ok_at is not null as recovering,
         coalesce(h.first_ok_at + interval '2 days', f.last_failed_at) as due_at
  from fails f
  join public.study_items i on i.id = f.study_item_id and not i.blocked
  left join hits h on h.study_item_id = f.study_item_id
  where h.first_ok_at is null or h.last_ok_at < h.first_ok_at + interval '2 days';

revoke all on public.error_notebook from anon, authenticated;
grant select on public.error_notebook to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Fuerza por tema (0-1): promedio de la última respuesta a cada pregunta y de la última nota de cada
-- flashcard repasada. Sin datos, el tema no aparece.
-- ---------------------------------------------------------------------------
create view public.topic_strength with (security_invoker = true) as
  with last_answer as (
    select distinct on (study_item_id) study_item_id, score
    from public.practice_answers order by study_item_id, id desc
  ), signals as (
    select i.owner_id, i.course_id, i.topic_id, a.score
    from last_answer a join public.study_items i on i.id = a.study_item_id
    where i.topic_id is not null and not i.blocked
    union all
    select c.owner_id, c.course_id, c.topic_id,
           case c.last_grade when 1 then 0 when 2 then 0.5 when 3 then 0.9 else 1 end
    from public.card_schedule c
    where c.topic_id is not null and c.last_grade is not null
  )
  select s.owner_id, s.course_id, s.topic_id, t.name,
         round(avg(s.score), 3) as strength, count(*)::integer as answers
  from signals s join public.topics t on t.id = s.topic_id
  group by s.owner_id, s.course_id, s.topic_id, t.name;

revoke all on public.topic_strength from anon, authenticated;
grant select on public.topic_strength to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Registrar la respuesta a un ejercicio suelto. La opción múltiple la corrige la base; en las demás la
-- persona dice si le salió (p_self: 0, 0.5 o 1).
-- ---------------------------------------------------------------------------
create function public.record_practice(p_item_id uuid, p_answer text default null, p_self numeric default null)
returns public.practice_answers
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_item public.study_items;
  v_score numeric;
  v_row public.practice_answers;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  select * into v_item from public.study_items
  where id = p_item_id and owner_id = v_owner and type <> 'flashcard' and not blocked;
  if not found then raise exception 'pregunta no encontrada' using errcode = 'EI404'; end if;
  if v_item.type = 'mcq' then
    if p_answer is null then raise exception 'falta la respuesta' using errcode = 'EI422'; end if;
    v_score := case when p_answer = (v_item.body ->> 'back') then 1 else 0 end;
  else
    if p_self is null or p_self not in (0, 0.5, 1) then raise exception 'nota inválida' using errcode = 'EI422'; end if;
    v_score := p_self;
  end if;
  insert into public.practice_answers (owner_id, study_item_id, score) values (v_owner, p_item_id, v_score)
  returning * into v_row;
  return v_row;
end $$;

revoke all on function public.record_practice(uuid, text, numeric) from public, anon, authenticated;
grant execute on function public.record_practice(uuid, text, numeric) to authenticated;

-- ---------------------------------------------------------------------------
-- Al enviar un simulacro, lo corregido por la base pasa al registro. Un intento en blanco no enseña
-- nada: no llena el cuaderno de errores.
-- ---------------------------------------------------------------------------
create function public.log_mock_answers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from jsonb_each_text(coalesce(new.answers, '{}'::jsonb)) a where btrim(a.value) <> '') then
    return new;
  end if;
  insert into public.practice_answers (owner_id, study_item_id, attempt_id, score)
  select new.owner_id, i.id, new.id, case when (g.value ->> 'correct')::boolean then 1 else 0 end
  from jsonb_each(coalesce(new.grading, '{}'::jsonb)) g
  join public.study_items i on i.id = g.key::uuid and i.owner_id = new.owner_id
  where jsonb_typeof(g.value -> 'correct') = 'boolean'
  on conflict (attempt_id, study_item_id) do nothing;
  return new;
end $$;

revoke all on function public.log_mock_answers() from public, anon, authenticated;

create trigger mock_attempts_log_answers after update of submitted_at on public.mock_attempts
  for each row when (old.submitted_at is null and new.submitted_at is not null)
  execute function public.log_mock_answers();

-- Autoevaluar una pregunta abierta de un intento enviado. Queda en grading.self; no cambia score.
create function public.grade_open_answer(p_attempt_id uuid, p_item_id uuid, p_self numeric) returns public.mock_attempts
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_attempt public.mock_attempts;
  v_key text := p_item_id::text;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if p_self is null or p_self not in (0, 0.5, 1) then raise exception 'nota inválida' using errcode = 'EI422'; end if;
  select * into v_attempt from public.mock_attempts
  where id = p_attempt_id and owner_id = v_owner and submitted_at is not null for update;
  if not found then raise exception 'intento no encontrado' using errcode = 'EI404'; end if;
  -- Solo las que la base no corrigió.
  if v_key is null or jsonb_typeof(v_attempt.grading -> v_key -> 'correct') is distinct from 'null' then
    raise exception 'pregunta no autoevaluable' using errcode = 'EI422';
  end if;
  update public.mock_attempts
  set grading = jsonb_set(grading, array[v_key, 'self'], to_jsonb(p_self))
  where id = p_attempt_id returning * into v_attempt;
  insert into public.practice_answers (owner_id, study_item_id, attempt_id, score)
  values (v_owner, p_item_id, p_attempt_id, p_self)
  on conflict (attempt_id, study_item_id) do update set score = excluded.score;
  return v_attempt;
end $$;

revoke all on function public.grade_open_answer(uuid, uuid, numeric) from public, anon, authenticated;
grant execute on function public.grade_open_answer(uuid, uuid, numeric) to authenticated;

-- ---------------------------------------------------------------------------
-- Simulacro con preguntas que ya existen: 'errores' (cuaderno), 'flojos' (temas con menos fuerza) o
-- 'mezcla' (lo que hace más que no se practica). Las preguntas de un simulacro aún no hecho no se usan.
-- ---------------------------------------------------------------------------
create function public.create_bank_mock(p_course_id uuid, p_source text, p_count integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_ids uuid[];
  v_minutes numeric;
  v_mock uuid;
  v_n integer;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if p_source is null or p_source not in ('errores', 'flojos', 'mezcla') or p_count is null or p_count not between 3 and 60 then
    raise exception 'datos inválidos' using errcode = 'EI422';
  end if;
  if not exists (select 1 from public.courses where id = p_course_id and owner_id = v_owner) then
    raise exception 'materia no encontrada' using errcode = 'EI404';
  end if;

  select array_agg(x.id) into v_ids from (
    select i.id
    from public.study_items i
    left join public.error_notebook e on e.study_item_id = i.id and e.owner_id = v_owner
    left join public.topic_strength s on s.topic_id = i.topic_id and s.owner_id = v_owner
    left join lateral (select max(a.answered_at) as at from public.practice_answers a where a.study_item_id = i.id) l on true
    where i.owner_id = v_owner and i.course_id = p_course_id and i.type <> 'flashcard' and not i.blocked
      and (not i.in_mock or l.at is not null or exists (
        select 1 from public.mock_questions q join public.mock_attempts t on t.mock_exam_id = q.mock_exam_id
        where q.study_item_id = i.id and t.submitted_at is not null))
      and (p_source <> 'errores' or e.study_item_id is not null)
      and (p_source <> 'flojos' or s.strength < 0.7)
    order by
      case p_source when 'errores' then extract(epoch from e.due_at) when 'flojos' then s.strength + random() * 0.2 end,
      l.at::date nulls first, random()
    limit p_count) x;
  v_n := coalesce(array_length(v_ids, 1), 0);
  if v_n < 3 then raise exception 'faltan preguntas' using errcode = 'EI409'; end if;

  select sum(case type when 'mcq' then 1.5 else 5 end) into v_minutes from public.study_items where id = any (v_ids);
  insert into public.mock_exams (owner_id, course_id, title, blueprint, time_limit_min)
  values (v_owner, p_course_id,
          case p_source when 'errores' then 'Repaso de errores' when 'flojos' then 'Temas flojos' else 'Mezcla de lo practicado' end
            || ' ' || to_char(now() at time zone 'America/Lima', 'DD/MM'),
          jsonb_build_object('based_on', 'bank', 'source', p_source, 'question_count', v_n),
          least(240, greatest(5, ceil(v_minutes)))::integer)
  returning id into v_mock;
  insert into public.mock_questions (mock_exam_id, position, owner_id, study_item_id)
  select v_mock, row_number() over (order by random()), v_owner, u.id from unnest(v_ids) as u (id);
  return v_mock;
end $$;

revoke all on function public.create_bank_mock(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.create_bank_mock(uuid, text, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Encolar ejercicios o un simulacro con las opciones de práctica: tema, temas flojos, dificultad y
-- "como el examen" (cantidad y tiempo del examen pasado). Lo demás lo valida enqueue_generation().
-- ---------------------------------------------------------------------------
create function public.enqueue_practice(p_course_id uuid, p_kind text, p_params jsonb default '{}'::jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_in jsonb := coalesce(p_params, '{}'::jsonb);
  v_extra jsonb;
  v_job uuid;
  v_existing jsonb;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if p_kind is null or p_kind not in ('exercises', 'mock') or jsonb_typeof(v_in) <> 'object' then
    raise exception 'datos inválidos' using errcode = 'EI422';
  end if;
  if coalesce(v_in ->> 'focus', 'flojos') <> 'flojos'
     or coalesce(v_in ->> 'difficulty', 'basico') not in ('basico', 'intermedio', 'avanzado')
     or coalesce(v_in ->> 'like_exam', 'true') <> 'true' then
    raise exception 'datos inválidos' using errcode = 'EI422';
  end if;
  if v_in ->> 'topic_id' is not null and not exists (
    select 1 from public.topics t
    where t.id::text = v_in ->> 'topic_id' and t.owner_id = v_owner and t.course_id = p_course_id) then
    raise exception 'tema no encontrado' using errcode = 'EI404';
  end if;
  v_extra := jsonb_strip_nulls(jsonb_build_object(
    'focus', v_in ->> 'focus', 'focus_topic_id', v_in ->> 'topic_id', 'difficulty', v_in ->> 'difficulty',
    'like_exam', case when p_kind = 'mock' and v_in ->> 'like_exam' = 'true' then true end));

  -- La misma petición repetida devuelve el mismo trabajo; otra distinta espera a que termine.
  select id, params into v_job, v_existing from public.jobs
  where owner_id = v_owner and course_id = p_course_id and kind = p_kind and status not in ('hecho', 'error')
  limit 1;
  if v_job is not null then
    if v_existing - 'count' - 'time_limit_min' = v_extra
       and (v_in ->> 'count' is null or v_existing ->> 'count' = v_in ->> 'count')
       and v_existing ->> 'time_limit_min' is not distinct from v_in ->> 'time_limit_min' then
      return v_job;
    end if;
    raise exception 'generación en curso' using errcode = 'EI423';
  end if;

  v_job := public.enqueue_generation(p_course_id, p_kind,
    jsonb_strip_nulls(jsonb_build_object('count', v_in -> 'count', 'time_limit_min', v_in -> 'time_limit_min')));
  update public.jobs set params = params || v_extra where id = v_job and owner_id = v_owner and attempts = 0;
  return v_job;
end $$;

revoke all on function public.enqueue_practice(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.enqueue_practice(uuid, text, jsonb) to authenticated;
