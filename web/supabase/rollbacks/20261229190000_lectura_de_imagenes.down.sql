-- Revierte 20261229190000_lectura_de_imagenes.sql. Lo ya leído de fotos y escaneos se conserva.
drop function if exists public.enqueue_ocr(uuid);
drop function if exists public.save_ocr(uuid, integer, integer, jsonb, jsonb, integer[], integer);
drop trigger if exists uploads_queue_ocr on public.uploads;
drop function if exists public.uploads_queue_ocr();
drop index if exists public.jobs_one_active_ocr;
delete from public.jobs where kind = 'ocr';
alter table public.jobs drop constraint jobs_kind_check;
alter table public.jobs
  add constraint jobs_kind_check check (kind in ('ingest', 'plan', 'flashcards', 'exercises', 'mock', 'sheet'));
alter table public.jobs drop constraint jobs_target_check;
alter table public.jobs
  add constraint jobs_target_check check (
    (kind = 'ingest' and upload_id is not null) or (kind <> 'ingest' and course_id is not null));
delete from public.llm_usage where purpose = 'ocr';
alter table public.llm_usage drop constraint llm_usage_purpose_check;
alter table public.llm_usage add constraint llm_usage_purpose_check check (purpose in ('classify', 'generate', 'mock', 'tutor'));
create or replace function public.claim_ingest_job() returns setof public.jobs
language sql security definer set search_path = '' as $$
  update public.jobs j
  set status = 'en_curso', attempts = j.attempts + 1, locked_at = now(), updated_at = now()
  where j.id = (
    select id from public.jobs
    where kind = 'ingest'
      and ((status = 'pendiente' and run_after <= now())
        or (status = 'en_curso' and attempts < 5 and locked_at < now() - interval '15 minutes'))
    order by run_after
    for update skip locked
    limit 1)
  returning j.*;
$$;
create or replace function public.course_counts() returns table (course_id uuid, reviews bigint, fresh bigint, cards bigint, materials bigint)
language sql stable security invoker set search_path = '' as $$
  select c.id, coalesce(s.reviews, 0), coalesce(s.fresh, 0), coalesce(s.cards, 0), coalesce(u.materials, 0)
  from public.courses c
  left join (select cs.course_id, count(*) as cards, count(*) filter (where cs.last_reviewed_at is null) as fresh,
                    count(*) filter (where cs.last_reviewed_at is not null and cs.due_at <= now()) as reviews
             from public.card_schedule cs group by cs.course_id) s on s.course_id = c.id
  left join (select up.course_id, count(*) as materials
             from public.uploads up where up.status = 'listo' group by up.course_id) u on u.course_id = c.id;
$$;
alter table public.uploads drop column if exists ocr_todo;
