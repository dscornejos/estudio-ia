-- Generación que se pausa, se retoma y se puede cancelar.
--
-- 1) claim_job: el worker da latidos (locked_at) cada minuto, así que una generación sin latido en
--    5 min está caída y se retoma; antes había que esperar 30 min tras cerrar el worker.
-- 2) claim_ingest_job: solo archivos, para que una generación larga no deje esperando a una subida.
-- 3) cancel_generation / resume_generation: la persona cancela su trabajo o reintenta ya uno en espera.

create or replace function public.claim_job() returns setof public.jobs
language sql security definer set search_path = '' as $$
  update public.jobs
  set status = 'error', last_error_code = 'abandonado', locked_at = null, updated_at = now()
  where status = 'en_curso' and attempts >= 5
    and locked_at < now() - case when kind = 'ingest' then interval '15 minutes' else interval '5 minutes' end;

  update public.jobs j
  set status = 'en_curso', attempts = j.attempts + 1, locked_at = now(), updated_at = now()
  where j.id = (
    select id from public.jobs
    where (status = 'pendiente' and run_after <= now())
       or (status = 'en_curso'
           and locked_at < now() - case when kind = 'ingest' then interval '15 minutes' else interval '5 minutes' end)
    order by run_after
    for update skip locked
    limit 1)
  returning j.*;
$$;

create function public.claim_ingest_job() returns setof public.jobs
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

-- Lo ya creado se conserva. El worker comprueba el estado antes de cada llamada al modelo y deja de gastar.
create function public.cancel_generation(p_job_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  update public.jobs
  set status = 'error', last_error_code = 'cancelado', locked_at = null, updated_at = now()
  where id = p_job_id and owner_id = auth.uid() and kind <> 'ingest' and status in ('pendiente', 'en_curso');
  if not found then raise exception 'trabajo no encontrado' using errcode = 'EI404'; end if;
end $$;

create function public.resume_generation(p_job_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  update public.jobs set run_after = now(), updated_at = now()
  where id = p_job_id and owner_id = auth.uid() and kind <> 'ingest' and status = 'pendiente';
  if not found then raise exception 'trabajo no encontrado' using errcode = 'EI404'; end if;
end $$;

-- Supabase concede EXECUTE a anon y authenticated por defecto: se revoca a cada uno.
revoke all on function public.claim_job() from public, anon, authenticated;
revoke all on function public.claim_ingest_job() from public, anon, authenticated;
revoke all on function public.cancel_generation(uuid) from public, anon, authenticated;
revoke all on function public.resume_generation(uuid) from public, anon, authenticated;
grant execute on function public.claim_job() to service_role;
grant execute on function public.claim_ingest_job() to service_role;
grant execute on function public.cancel_generation(uuid) to authenticated;
grant execute on function public.resume_generation(uuid) to authenticated;
