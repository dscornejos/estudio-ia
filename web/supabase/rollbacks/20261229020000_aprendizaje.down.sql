-- Revierte 20261229020000_aprendizaje.sql. Se pierden las correcciones del perfil, la seguridad y los
-- motivos de fallo; las fechas de repaso ya calculadas se conservan.
drop function if exists public.forget_learner();
drop view if exists public.learner_events;
drop function if exists public.annotate_practice(bigint, text, text);
drop view if exists public.topic_strength;
create or replace function public.record_review(p_item_id uuid, p_grade integer) returns public.reviews
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_prev record;
  v_ease numeric;
  v_reps integer;
  v_interval integer;
  v_row public.reviews;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if p_grade is null or p_grade not between 1 and 4 then raise exception 'nota inválida' using errcode = 'EI422'; end if;
  if not exists (select 1 from public.study_items
                 where id = p_item_id and owner_id = v_owner and type = 'flashcard' and not blocked) then
    raise exception 'tarjeta no encontrada' using errcode = 'EI404';
  end if;
  select ease, interval_days, reps into v_prev from public.card_schedule
  where study_item_id = p_item_id and owner_id = v_owner;

  if p_grade = 1 then
    v_ease := greatest(1.3, v_prev.ease - 0.2);
    v_reps := 0;
    v_interval := 1;
  else
    v_ease := least(5, greatest(1.3, v_prev.ease + case p_grade when 4 then 0.15 when 2 then -0.15 else 0 end));
    v_reps := v_prev.reps + 1;
    v_interval := case
      when v_reps = 1 then case when p_grade = 4 then 4 else 1 end
      when v_reps = 2 then case when p_grade = 4 then 8 else 3 end
      else round(v_prev.interval_days * case p_grade when 2 then 1.2 when 4 then v_ease * 1.3 else v_ease end)
    end;
    v_interval := least(36500, greatest(1, v_interval));
  end if;

  insert into public.reviews (owner_id, study_item_id, grade, ease, interval_days, reps, due_at)
  values (v_owner, p_item_id, p_grade, v_ease, v_interval, v_reps, now() + make_interval(days => v_interval))
  returning * into v_row;
  return v_row;
end $$;
drop function if exists public.personal_factor(uuid, uuid, uuid);
drop function if exists public.learner_memory(uuid);
drop function if exists public.learner_memory_of(uuid, uuid);
drop view if exists public.card_schedule;
drop function if exists public.exam_target(uuid, date);
create view public.card_schedule with (security_invoker = true) as
  select i.id as study_item_id, i.owner_id, i.course_id, i.topic_id,
         coalesce(r.due_at, i.created_at) as due_at,
         coalesce(r.ease, 2.5) as ease, coalesce(r.interval_days, 0) as interval_days,
         coalesce(r.reps, 0) as reps, r.grade as last_grade, r.reviewed_at as last_reviewed_at
  from public.study_items i
  left join lateral (
    select rv.due_at, rv.ease, rv.interval_days, rv.reps, rv.grade, rv.reviewed_at
    from public.reviews rv
    where rv.study_item_id = i.id
    order by rv.reviewed_at desc, rv.id desc
    limit 1) r on true
  where i.type = 'flashcard' and not i.blocked;
revoke all on public.card_schedule from anon, authenticated;
grant select on public.card_schedule to authenticated, service_role;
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
alter table public.reviews drop column if exists base_days, drop column if exists factor, drop column if exists reason;
alter table public.practice_answers drop column if exists confidence, drop column if exists cause;
drop table if exists public.learner_topics;
drop table if exists public.learner_settings;
