-- La app aprende del estudiante, sin IA: qué se le olvida y cada cuánto, por qué falla, qué tan bien
-- calibra su seguridad, y lo que la persona corrige de ese perfil. Diseño: design_docs/aprendizaje.md.
-- Reversión: supabase/rollbacks/20261229020000_aprendizaje.down.sql

-- ---------------------------------------------------------------------------
-- 1. Lo que la persona decide sobre su perfil: qué puede cambiar la app, desde cuándo cuenta lo que hizo
--    y qué temas corrige a mano. Solo afecta a su propia cuenta.
-- ---------------------------------------------------------------------------
create table public.learner_settings (
  owner_id        uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  adapt_intervals boolean not null default true,  -- fechas de repaso
  adapt_practice  boolean not null default true,  -- dificultad, técnica e indicaciones a la IA
  adapt_session   boolean not null default true,  -- orden y tamaño de la sesión, y qué toca hoy
  best_time       text check (best_time in ('madrugada', 'manana', 'tarde', 'noche')),
  learn_since     timestamptz,                    -- lo anterior ya no cuenta para el perfil
  updated_at      timestamptz not null default now()
);
alter table public.learner_settings enable row level security;
create policy learner_settings_select_own on public.learner_settings for select to authenticated using (owner_id = auth.uid());
create policy learner_settings_insert_own on public.learner_settings for insert to authenticated with check (owner_id = auth.uid());
create policy learner_settings_update_own on public.learner_settings for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
revoke all on public.learner_settings from anon, authenticated;
grant select, insert, update on public.learner_settings to authenticated;
grant select on public.learner_settings to service_role;

create table public.learner_topics (
  topic_id   uuid primary key references public.topics (id) on delete cascade,
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  belief     text check (belief in ('flojo', 'dominado')),  -- manda sobre lo medido
  since      timestamptz,                                    -- "empezar de cero" en este tema
  updated_at timestamptz not null default now()
);
create index learner_topics_owner on public.learner_topics (owner_id);
alter table public.learner_topics enable row level security;
create policy learner_topics_select_own on public.learner_topics for select to authenticated using (owner_id = auth.uid());
create policy learner_topics_insert_own on public.learner_topics for insert to authenticated
  with check (owner_id = auth.uid() and exists (select 1 from public.topics t where t.id = topic_id and t.owner_id = auth.uid()));
create policy learner_topics_update_own on public.learner_topics for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and exists (select 1 from public.topics t where t.id = topic_id and t.owner_id = auth.uid()));
create policy learner_topics_delete_own on public.learner_topics for delete to authenticated using (owner_id = auth.uid());
revoke all on public.learner_topics from anon, authenticated;
grant select, insert, update, delete on public.learner_topics to authenticated;
grant select on public.learner_topics to service_role;

-- ---------------------------------------------------------------------------
-- 2. Seguridad antes de ver la respuesta y motivo del fallo (ambos opcionales).
-- ---------------------------------------------------------------------------
alter table public.practice_answers
  add column confidence text check (confidence in ('seguro', 'duda')),
  add column cause      text check (cause in ('no_sabia', 'confundi', 'procedimiento', 'distraccion'));

create function public.annotate_practice(p_answer_id bigint, p_confidence text default null, p_cause text default null)
returns public.practice_answers
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_row public.practice_answers;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if coalesce(p_confidence, 'seguro') not in ('seguro', 'duda')
     or coalesce(p_cause, 'confundi') not in ('no_sabia', 'confundi', 'procedimiento', 'distraccion') then
    raise exception 'datos inválidos' using errcode = 'EI422';
  end if;
  select * into v_row from public.practice_answers where id = p_answer_id and owner_id = v_owner for update;
  if not found then raise exception 'respuesta no encontrada' using errcode = 'EI404'; end if;
  if p_cause is not null and v_row.score = 1 then raise exception 'no hubo fallo' using errcode = 'EI422'; end if;
  update public.practice_answers
  set confidence = coalesce(p_confidence, confidence), cause = coalesce(p_cause, cause)
  where id = p_answer_id returning * into v_row;
  return v_row;
end $$;
revoke all on function public.annotate_practice(bigint, text, text) from public, anon, authenticated;
grant execute on function public.annotate_practice(bigint, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Repaso con intervalo personal. base_days es el intervalo de SM-2 sin ajustar: el ajuste se aplica
--    encima y no se acumula de un repaso al siguiente. reason dice por qué cambió.
-- ---------------------------------------------------------------------------
alter table public.reviews
  add column base_days integer check (base_days between 0 and 36500),  -- null: anterior a esta migración
  add column factor    numeric(4, 2) not null default 1 check (factor between 0.3 and 3),
  add column reason    text not null default 'normal' check (reason in ('normal', 'olvido', 'memoria', 'examen'));

-- Día en que toca ver una tarjeta antes de un examen: repartidas en la semana previa, siempre la misma fecha.
create function public.exam_target(p_item uuid, p_exam date) returns date
language sql immutable set search_path = '' as $$
  select p_exam - 1 - mod(abs(hashtext(p_item::text)::bigint), 7)::integer;
$$;
revoke all on function public.exam_target(uuid, date) from public, anon, authenticated;
grant execute on function public.exam_target(uuid, date) to authenticated, service_role;

-- due_at: con un examen por delante, lo que estaba programado para después se adelanta a su día (también lo
-- repasado antes de poner la fecha). Lo guardado en reviews no cambia: pasado el examen, vuelve su fecha.
create or replace view public.card_schedule with (security_invoker = true) as
  select i.id as study_item_id, i.owner_id, i.course_id, i.topic_id,
         case when c.exam_date > (now() at time zone 'America/Lima')::date and coalesce(ls.adapt_intervals, true)
                   and (r.reviewed_at at time zone 'America/Lima')::date < public.exam_target(i.id, c.exam_date)
              then least(r.due_at, public.exam_target(i.id, c.exam_date)::timestamp at time zone 'America/Lima')
              else coalesce(r.due_at, i.created_at) end as due_at,
         coalesce(r.ease, 2.5) as ease, coalesce(r.interval_days, 0) as interval_days,
         coalesce(r.reps, 0) as reps, r.grade as last_grade, r.reviewed_at as last_reviewed_at,
         coalesce(r.base_days, r.interval_days, 0) as base_days, coalesce(r.factor, 1) as factor
  from public.study_items i
  left join public.courses c on c.id = i.course_id
  left join public.learner_settings ls on ls.owner_id = i.owner_id
  left join lateral (
    select rv.due_at, rv.ease, rv.interval_days, rv.reps, rv.grade, rv.reviewed_at, rv.base_days, rv.factor
    from public.reviews rv
    where rv.study_item_id = i.id
    order by rv.reviewed_at desc, rv.id desc
    limit 1) r on true
  where i.type = 'flashcard' and not i.blocked;

-- Memoria de la persona en una materia (topic_id null) y en cada tema.
-- Modelo: probabilidad de recordar tras t días = 0,9 ^ (t / (m · base)). m es el ajuste: 1 = el intervalo
-- normal deja un 90 % de recuerdo; 0,7 = se le olvida antes. Se busca la m más probable en una rejilla,
-- partiendo de m = 1 (y cada tema, de la m de la materia) para que pocos repasos casi no la muevan.
-- Solo cuentan repasos con intervalo base de 2 días o más (los de 1 día no se pueden acortar) y hechos a su
-- tiempo: acertar mucho antes, por ejemplo por un examen, no dice cuánto dura el recuerdo.
create function public.learner_memory_of(p_owner uuid, p_course uuid)
returns table (topic_id uuid, reviews integer, recalled integer, factor numeric)
language sql stable security definer set search_path = '' as $$
  with seen as (
    select i.topic_id, r.grade, r.reviewed_at,
           lag(r.reviewed_at) over w as prev_at,
           lag(coalesce(r.base_days, r.interval_days)) over w as prev_base
    from public.reviews r
    join public.study_items i on i.id = r.study_item_id
    where r.owner_id = p_owner and i.owner_id = p_owner and i.course_id = p_course and not i.blocked
      and r.reviewed_at > now() - interval '400 days'
    window w as (partition by r.study_item_id order by r.reviewed_at, r.id)
  ), ev as (
    select s.topic_id, s.grade >= 2 as ok,
           least(10, extract(epoch from s.reviewed_at - s.prev_at) / 86400.0 / s.prev_base)::float8 as x
    from seen s
    left join public.learner_settings ls on ls.owner_id = p_owner
    left join public.learner_topics lt on lt.topic_id = s.topic_id
    where s.prev_base >= 2
      and s.reviewed_at - s.prev_at >= interval '12 hours'
      and extract(epoch from s.reviewed_at - s.prev_at) / 86400.0 >= 0.4 * s.prev_base
      and s.reviewed_at > now() - interval '365 days'
      and s.reviewed_at > coalesce(ls.learn_since, '-infinity') and s.reviewed_at > coalesce(lt.since, '-infinity')
  ), grid as (
    select (g * 0.05)::float8 as m from generate_series(10, 32) g
  ), fit as (
    select ev.topic_id, grouping(ev.topic_id) = 1 as whole, grid.m,
           sum(case when ev.ok then ev.x / grid.m * ln(0.9::float8)
                    else ln(greatest(1e-6::float8, 1 - power(0.9::float8, ev.x / grid.m))) end) as ll
    from ev cross join grid
    group by grouping sets ((ev.topic_id, grid.m), (grid.m))
  ), course as (
    select m from fit where whole order by ll - power(ln(m), 2) / (2 * 0.0625) desc, abs(m - 1) limit 1
  ), best as (
    select distinct on (f.topic_id) f.topic_id, f.m
    from fit f cross join course c
    where not f.whole and f.topic_id is not null
    order by f.topic_id, f.ll - power(ln(f.m) - ln(c.m), 2) / (2 * 0.0625) desc, abs(f.m - c.m)
  )
  select null::uuid, count(*)::integer, (count(*) filter (where ev.ok))::integer, (select m from course)::numeric(4, 2)
  from ev having count(*) > 0
  union all
  select ev.topic_id, count(*)::integer, (count(*) filter (where ev.ok))::integer, max(b.m)::numeric(4, 2)
  from ev join best b on b.topic_id = ev.topic_id
  group by ev.topic_id;
$$;
revoke all on function public.learner_memory_of(uuid, uuid) from public, anon, authenticated;

create function public.learner_memory(p_course_id uuid)
returns table (topic_id uuid, reviews integer, recalled integer, factor numeric)
language sql stable security definer set search_path = '' as $$
  select m.topic_id, m.reviews, m.recalled, m.factor from public.learner_memory_of(auth.uid(), p_course_id) m;
$$;
revoke all on function public.learner_memory(uuid) from public, anon, authenticated;
grant execute on function public.learner_memory(uuid) to authenticated;

-- Mínimos para fiarse: 15 repasos en la materia y 10 en el tema (iguales a MIN_MEMORY en
-- web/lib/study/learner/profile.ts). Con menos, el intervalo es el normal.
create function public.personal_factor(p_owner uuid, p_course uuid, p_topic uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  with f as (
    select coalesce(
      (select case when coalesce(ls.adapt_intervals, true) then null else 1 end
       from public.learner_settings ls where ls.owner_id = p_owner),
      (select m.factor from public.learner_memory_of(p_owner, p_course) m
       where (m.topic_id = p_topic and m.reviews >= 10) or (m.topic_id is null and m.reviews >= 15)
       order by m.topic_id nulls last limit 1),
      1) as value)
  -- La corrección del estudiante manda: lo que dice dominar no se acerca y lo que dice que le cuesta no se aleja.
  select case (select lt.belief from public.learner_topics lt where lt.owner_id = p_owner and lt.topic_id = p_topic)
           when 'dominado' then greatest(f.value, 1)
           when 'flojo' then least(f.value, 1)
           else f.value end
  from f;
$$;
revoke all on function public.personal_factor(uuid, uuid, uuid) from public, anon, authenticated;

create or replace function public.record_review(p_item_id uuid, p_grade integer) returns public.reviews
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_prev record;
  v_ease numeric;
  v_reps integer;
  v_base integer;
  v_interval integer;
  v_factor numeric := 1;
  v_reason text := 'normal';
  v_exam_days integer;
  v_cap integer;
  v_elapsed numeric;
  v_row public.reviews;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if p_grade is null or p_grade not between 1 and 4 then raise exception 'nota inválida' using errcode = 'EI422'; end if;
  if not exists (select 1 from public.study_items
                 where id = p_item_id and owner_id = v_owner and type = 'flashcard' and not blocked) then
    raise exception 'tarjeta no encontrada' using errcode = 'EI404';
  end if;
  select ease, base_days, factor, reps, course_id, topic_id, last_reviewed_at into v_prev from public.card_schedule
  where study_item_id = p_item_id and owner_id = v_owner;

  if p_grade = 1 then
    v_ease := greatest(1.3, v_prev.ease - 0.2);
    v_reps := 0;
    v_base := 1;
  else
    v_ease := least(5, greatest(1.3, v_prev.ease + case p_grade when 4 then 0.15 when 2 then -0.15 else 0 end));
    v_reps := v_prev.reps + 1;
    v_base := case
      when v_reps = 1 then case when p_grade = 4 then 4 else 1 end
      when v_reps = 2 then case when p_grade = 4 then 8 else 3 end
      else round(v_prev.base_days * case p_grade when 2 then 1.2 when 4 then v_ease * 1.3 else v_ease end)
    end;
    -- Repaso muy adelantado (por el examen): acertar tan pronto no prueba que aguante más, así que el
    -- intervalo no crece como si hubiera esperado completo.
    v_elapsed := extract(epoch from now() - v_prev.last_reviewed_at) / 86400.0;
    if v_reps >= 3 and v_elapsed < 0.6 * v_prev.base_days * v_prev.factor then
      v_ease := v_prev.ease;
      v_base := greatest(v_prev.base_days, round(v_elapsed * v_ease));
    end if;
    v_base := least(36500, greatest(1, v_base));
  end if;
  v_interval := v_base;

  if v_base >= 2 then
    v_factor := public.personal_factor(v_owner, v_prev.course_id, v_prev.topic_id);
    v_interval := least(36500, greatest(1, round(v_base * v_factor)));
    v_reason := case when v_interval < v_base and v_factor <= 0.85 then 'olvido' when v_interval > v_base and v_factor >= 1.15 then 'memoria' else 'normal' end;
    -- Con examen a la vista, toda tarjeta vuelve antes de esa fecha: en su día (exam_target) o, si ya pasó, la víspera.
    select c.exam_date - (now() at time zone 'America/Lima')::date,
           public.exam_target(p_item_id, c.exam_date) - (now() at time zone 'America/Lima')::date into v_exam_days, v_cap
    from public.courses c
    where c.id = v_prev.course_id
      and not exists (select 1 from public.learner_settings ls where ls.owner_id = v_owner and not ls.adapt_intervals);
    if v_exam_days >= 2 then
      if v_cap < 1 then v_cap := v_exam_days - 1; end if;
      if v_interval > v_cap then
        v_interval := v_cap;
        v_reason := 'examen';
      end if;
    end if;
  end if;

  insert into public.reviews (owner_id, study_item_id, grade, ease, interval_days, reps, due_at, base_days, factor, reason)
  values (v_owner, p_item_id, p_grade, v_ease, v_interval, v_reps, now() + make_interval(days => v_interval), v_base, v_factor, v_reason)
  returning * into v_row;
  return v_row;
end $$;
revoke all on function public.record_review(uuid, integer) from public, anon;
grant execute on function public.record_review(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Todo lo respondido, en una sola forma, para calcular el perfil en la app. Respeta "olvidar".
--    kind: nueva (primera vez que ve la tarjeta), repaso, practica o simulacro.
-- ---------------------------------------------------------------------------
create view public.learner_events with (security_invoker = true) as
  with ev as (
    select r.owner_id, r.study_item_id,
           case when lag(r.id) over (partition by r.owner_id, r.study_item_id order by r.reviewed_at, r.id) is null
                then 'nueva' else 'repaso' end as kind,
           case when r.grade >= 2 then 1 else 0 end::numeric as score,
           r.reviewed_at as at, null::text as confidence, null::text as cause
    from public.reviews r
    union all
    select a.owner_id, a.study_item_id, case when a.attempt_id is null then 'practica' else 'simulacro' end,
           a.score, a.answered_at, a.confidence, a.cause
    from public.practice_answers a
  )
  select ev.owner_id, i.course_id, i.topic_id, ev.study_item_id, ev.kind, ev.score, ev.at, ev.confidence, ev.cause,
         case when i.body ->> 'difficulty' ~ '^[1-3]$' then (i.body ->> 'difficulty')::integer end as difficulty
  from ev
  join public.study_items i on i.id = ev.study_item_id and i.owner_id = ev.owner_id and not i.blocked
  left join public.learner_settings s on s.owner_id = ev.owner_id
  left join public.learner_topics t on t.topic_id = i.topic_id
  where ev.at > coalesce(s.learn_since, '-infinity') and ev.at > coalesce(t.since, '-infinity');
revoke all on public.learner_events from anon, authenticated;
grant select on public.learner_events to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Fuerza por tema: ahora respeta "olvidar" y las correcciones. strength es la que usa la app
--    (flojo ≤ 0,3; dominado ≥ 0,9); measured, lo que se midió (null sin respuestas).
-- ---------------------------------------------------------------------------
create or replace view public.topic_strength with (security_invoker = true) as
  with last_answer as (
    select distinct on (owner_id, study_item_id) owner_id, study_item_id, score, answered_at
    from public.practice_answers order by owner_id, study_item_id, id desc
  ), signals as (
    select i.owner_id, i.topic_id, a.score, a.answered_at as at
    from last_answer a join public.study_items i on i.id = a.study_item_id
    where i.topic_id is not null and not i.blocked
    union all
    select c.owner_id, c.topic_id,
           case c.last_grade when 1 then 0 when 2 then 0.5 when 3 then 0.9 else 1 end, c.last_reviewed_at
    from public.card_schedule c
    where c.topic_id is not null and c.last_grade is not null
  ), measured as (
    select s.topic_id, round(avg(s.score), 3) as value, count(*)::integer as answers
    from signals s
    left join public.learner_settings ls on ls.owner_id = s.owner_id
    left join public.learner_topics lt on lt.topic_id = s.topic_id
    where s.at > coalesce(ls.learn_since, '-infinity') and s.at > coalesce(lt.since, '-infinity')
    group by s.topic_id
  )
  select t.owner_id, t.course_id, t.id as topic_id, t.name,
         case b.belief when 'flojo' then least(coalesce(m.value, 0.3), 0.3)
                       when 'dominado' then greatest(coalesce(m.value, 0.9), 0.9)
                       else m.value end as strength,
         coalesce(m.answers, 0) as answers, m.value as measured, b.belief
  from public.topics t
  left join measured m on m.topic_id = t.id
  left join public.learner_topics b on b.topic_id = t.id
  where m.topic_id is not null or b.belief is not null;

-- ---------------------------------------------------------------------------
-- 6. Borrar lo aprendido: se empieza de cero y se eliminan seguridad, motivos y correcciones. Los repasos
--    y respuestas siguen (son el calendario y el progreso), pero dejan de contar para el perfil.
-- ---------------------------------------------------------------------------
create function public.forget_learner() returns void
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := auth.uid();
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  insert into public.learner_settings (owner_id, learn_since) values (v_owner, now())
  on conflict (owner_id) do update set learn_since = now(), best_time = null, updated_at = now();
  delete from public.learner_topics where owner_id = v_owner;
  update public.practice_answers set confidence = null, cause = null
  where owner_id = v_owner and (confidence is not null or cause is not null);
end $$;
revoke all on function public.forget_learner() from public, anon, authenticated;
grant execute on function public.forget_learner() to authenticated;
