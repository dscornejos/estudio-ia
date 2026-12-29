-- Leer el texto de fotos, escaneos y diapositivas que son una imagen. Hasta ahora esas páginas quedaban sin
-- texto para siempre: no servían para generar, buscar, citar ni subrayar.
-- 1) uploads.ocr_todo: qué páginas faltan. ocr_pages pasa a ser cuántas son.
-- 2) Trabajo 'ocr' por archivo: {"engine":"local"} se encola solo; {"engine":"ia"} lo pide la persona para
--    lo que el lector local no entendió (letra a mano).
-- 3) save_ocr: guarda páginas, trozos y avance en una sola transacción.
-- Reversión: supabase/rollbacks/20261229190000_lectura_de_imagenes.down.sql

alter table public.uploads add column ocr_todo integer[] not null default '{}';

alter table public.jobs drop constraint jobs_kind_check;
alter table public.jobs
  add constraint jobs_kind_check check (kind in ('ingest', 'ocr', 'plan', 'flashcards', 'exercises', 'mock', 'sheet'));
alter table public.jobs drop constraint jobs_target_check;
alter table public.jobs
  add constraint jobs_target_check check (
    (kind in ('ingest', 'ocr') and upload_id is not null) or (kind not in ('ingest', 'ocr') and course_id is not null));
create unique index jobs_one_active_ocr on public.jobs (upload_id) where kind = 'ocr' and status in ('pendiente', 'en_curso');

alter table public.llm_usage drop constraint llm_usage_purpose_check;
alter table public.llm_usage add constraint llm_usage_purpose_check
  check (purpose in ('classify', 'generate', 'mock', 'tutor', 'ocr'));

-- Al quedar listo un archivo con páginas por leer, se encola su lectura.
create function public.uploads_queue_ocr() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.jobs (owner_id, kind, upload_id, params) values (new.owner_id, 'ocr', new.id, '{"engine":"local"}')
  on conflict do nothing;
  return null;
end $$;
revoke all on function public.uploads_queue_ocr() from public, anon, authenticated;
create trigger uploads_queue_ocr after update of status on public.uploads
  for each row when (new.status = 'listo' and old.status is distinct from 'listo' and cardinality(new.ocr_todo) > 0)
  execute function public.uploads_queue_ocr();

-- Lo que ya se había subido y quedó sin leer también se lee.
update public.uploads u set ocr_todo = array(
  select n from generate_series(1, u.pages) n
  where not exists (select 1 from public.upload_texts t where t.upload_id = u.id and t.page = n) order by n)
where u.status = 'listo' and u.ocr_pages > 0 and u.pages > 0;
insert into public.jobs (owner_id, kind, upload_id, params)
select owner_id, 'ocr', id, '{"engine":"local"}' from public.uploads where status = 'listo' and cardinality(ocr_todo) > 0;

-- Los archivos van antes que las lecturas: leer un libro escaneado va por tramos y no debe retener una subida.
create or replace function public.claim_ingest_job() returns setof public.jobs
language sql security definer set search_path = '' as $$
  update public.jobs j
  set status = 'en_curso', attempts = j.attempts + 1, locked_at = now(), updated_at = now()
  where j.id = (
    select id from public.jobs
    where kind in ('ingest', 'ocr')
      and ((status = 'pendiente' and run_after <= now())
        or (status = 'en_curso' and attempts < 5
            and locked_at < now() - case when kind = 'ingest' then interval '15 minutes' else interval '5 minutes' end))
    order by (kind = 'ocr'), run_after
    for update skip locked
    limit 1)
  returning j.*;
$$;

-- Guarda un grupo de páginas leídas. p_done: páginas que ya no hay que leer (con texto o en blanco). p_from y
-- p_next: hasta qué página iba y va el trabajo; si no coincide, otro proceso lo tomó y aquí no se guarda nada.
create function public.save_ocr(p_job_id uuid, p_from integer, p_next integer, p_pages jsonb, p_chunks jsonb, p_done integer[], p_progress integer)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_job public.jobs;
  v_up public.uploads;
  v_index integer;
begin
  select * into v_job from public.jobs where id = p_job_id and kind = 'ocr' and status = 'en_curso' for update;
  if not found or coalesce((v_job.result ->> 'next')::integer, 0) <> p_from then return false; end if;
  select * into v_up from public.uploads where id = v_job.upload_id and status = 'listo' for update;
  if not found then return false; end if;

  insert into public.upload_texts (upload_id, page, owner_id, content, source)
  select v_up.id, (p ->> 'page')::integer, v_up.owner_id, p ->> 'text', 'ocr' from jsonb_array_elements(p_pages) p
  on conflict (upload_id, page) do update set content = excluded.content, source = 'ocr';

  select coalesce(max(chunk_index) + 1, 0) into v_index from public.chunks where upload_id = v_up.id;
  insert into public.chunks (owner_id, course_id, upload_id, chunk_index, page_start, page_end, content)
  select v_up.owner_id, v_up.course_id, v_up.id, v_index + (c ->> 'index')::integer, (c ->> 'pageStart')::integer, (c ->> 'pageEnd')::integer, c ->> 'content'
  from jsonb_array_elements(p_chunks) c;

  update public.uploads set
    ocr_todo = array(select n from unnest(ocr_todo) n where n <> all (p_done) order by n),
    ocr_pages = (select count(*) from unnest(ocr_todo) n where n <> all (p_done)),
    text_chars = (select coalesce(sum(char_length(content)), 0) from public.upload_texts where upload_id = v_up.id)
  where id = v_up.id;
  update public.jobs set
    result = coalesce(result, '{}'::jsonb) || jsonb_build_object('next', p_next),
    progress = greatest(progress, least(p_progress, 99)), updated_at = now()
  where id = p_job_id;
  return true;
end $$;
revoke all on function public.save_ocr(uuid, integer, integer, jsonb, jsonb, integer[], integer) from public, anon, authenticated;
grant execute on function public.save_ocr(uuid, integer, integer, jsonb, jsonb, integer[], integer) to service_role;

-- La persona pide leer con IA lo que quedó sin leer.
create function public.enqueue_ocr(p_upload_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_job uuid;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if not exists (select 1 from public.uploads where id = p_upload_id and owner_id = v_owner) then
    raise exception 'archivo no encontrado' using errcode = 'EI404';
  end if;
  if not exists (select 1 from public.uploads where id = p_upload_id and status = 'listo' and cardinality(ocr_todo) > 0) then
    raise exception 'nada por leer' using errcode = 'EI422';
  end if;
  insert into public.jobs (owner_id, kind, upload_id, params) values (v_owner, 'ocr', p_upload_id, '{"engine":"ia"}')
  on conflict do nothing returning id into v_job;
  if v_job is null then raise exception 'ya se está leyendo' using errcode = 'EI423'; end if;
  return v_job;
end $$;
revoke all on function public.enqueue_ocr(uuid) from public, anon, authenticated;
grant execute on function public.enqueue_ocr(uuid) to authenticated;

-- Inicio: un archivo del que aún no se leyó nada no cuenta como material para estudiar.
create or replace function public.course_counts() returns table (course_id uuid, reviews bigint, fresh bigint, cards bigint, materials bigint)
language sql stable security invoker set search_path = '' as $$
  select c.id, coalesce(s.reviews, 0), coalesce(s.fresh, 0), coalesce(s.cards, 0), coalesce(u.materials, 0)
  from public.courses c
  left join (select cs.course_id, count(*) as cards, count(*) filter (where cs.last_reviewed_at is null) as fresh,
                    count(*) filter (where cs.last_reviewed_at is not null and cs.due_at <= now()) as reviews
             from public.card_schedule cs group by cs.course_id) s on s.course_id = c.id
  left join (select up.course_id, count(*) as materials
             from public.uploads up where up.status = 'listo' and up.text_chars > 0 group by up.course_id) u on u.course_id = c.id;
$$;
