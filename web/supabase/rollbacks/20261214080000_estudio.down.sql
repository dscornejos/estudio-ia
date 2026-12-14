-- Reversión de 20261214080000_estudio.sql. Borra planes, ítems, repasos y simulacros, y los
-- trabajos de generación (los de ingesta se conservan).
drop function if exists public.enqueue_generation(uuid, text, jsonb);
drop function if exists public.submit_attempt(uuid, jsonb);
drop function if exists public.record_review(uuid, integer);
drop table if exists public.mock_attempts;
drop table if exists public.mock_questions;
drop table if exists public.mock_exams;
drop view if exists public.card_schedule;
drop table if exists public.reviews;
drop table if exists public.study_items;
drop function if exists public.study_items_source_gone();
drop table if exists public.study_plans;

delete from public.jobs where kind <> 'ingest';
drop index if exists public.jobs_owner_course_kind;
drop index if exists public.jobs_one_active_generation;
alter table public.jobs
  drop constraint if exists jobs_target_check,
  drop column if exists result,
  drop column if exists result_ref,
  drop column if exists params,
  drop column if exists course_id,
  drop constraint jobs_kind_check,
  add constraint jobs_kind_check check (kind in ('ingest'));

-- claim_job vuelve a la versión de 20261214060000_material.sql.
create or replace function public.claim_job() returns setof public.jobs
language sql security definer set search_path = '' as $$
  update public.jobs j
  set status = 'en_curso', attempts = j.attempts + 1, locked_at = now(), updated_at = now()
  where j.id = (
    select id from public.jobs
    where (status = 'pendiente' and run_after <= now())
       or (status = 'en_curso' and locked_at < now() - interval '15 minutes')
    order by run_after
    for update skip locked
    limit 1)
  returning j.*;
$$;
