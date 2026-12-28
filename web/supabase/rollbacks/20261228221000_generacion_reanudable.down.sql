drop function if exists public.resume_generation(uuid);
drop function if exists public.cancel_generation(uuid);
drop function if exists public.claim_ingest_job();
-- claim_job con el lease anterior (20261214080000_estudio.sql).
create or replace function public.claim_job() returns setof public.jobs
language sql security definer set search_path = '' as $$
  update public.jobs
  set status = 'error', last_error_code = 'abandonado', locked_at = null, updated_at = now()
  where status = 'en_curso' and attempts >= 5
    and locked_at < now() - case when kind = 'ingest' then interval '15 minutes' else interval '30 minutes' end;

  update public.jobs j
  set status = 'en_curso', attempts = j.attempts + 1, locked_at = now(), updated_at = now()
  where j.id = (
    select id from public.jobs
    where (status = 'pendiente' and run_after <= now())
       or (status = 'en_curso'
           and locked_at < now() - case when kind = 'ingest' then interval '15 minutes' else interval '30 minutes' end)
    order by run_after
    for update skip locked
    limit 1)
  returning j.*;
$$;
