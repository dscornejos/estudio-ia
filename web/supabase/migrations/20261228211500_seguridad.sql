-- Refuerzo de seguridad y rendimiento sobre lo ya existente.
-- Reversión: supabase/rollbacks/20261228211500_seguridad.down.sql
--
-- 1. Funciones internas: Supabase concede EXECUTE a anon y authenticated por defecto en el esquema
--    public, así que "revoke ... from public" no bastaba. Cualquiera con la clave pública podía llamar
--    a claim_job() y quedarse con trabajos ajenos (ids y estado; nunca contenido).
-- 2. Un archivo cuya ingesta se abandona deja de quedarse en "procesando" para siempre.
-- 3. Volver a subir un archivo que falló ya no choca con el índice de duplicados.
-- 4. Límites por cuenta y limpieza de objetos huérfanos del almacenamiento.
-- 5. Índices para los borrados en cascada.

-- ---------------------------------------------------------------------------
-- 1. Permisos de ejecución: se quita todo y se concede solo lo que usa la app.
-- ---------------------------------------------------------------------------
-- Las funciones futuras ya no se conceden solas a anon ni authenticated (rol que aplica migraciones).
alter default privileges in schema public revoke execute on functions from anon, authenticated;

revoke all on function
  public.claim_job(), public.storage_used(uuid), public.quota_bytes(uuid),
  public.handle_new_user(), public.audit_log_immutable(), public.study_items_source_gone()
  from public, anon, authenticated;
grant execute on function public.claim_job(), public.storage_used(uuid), public.quota_bytes(uuid) to service_role;

-- Exigen sesión: nada que hacer sin ella.
revoke all on function
  public.audit(text), public.is_operator(), public.my_storage(),
  public.create_upload(uuid, text, bigint, text, boolean), public.mark_uploaded(uuid),
  public.search_chunks(uuid, text, integer)
  from public, anon;

-- La vista es de solo lectura para su dueño.
revoke all on public.current_consents from anon, authenticated;
grant select on public.current_consents to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Si un trabajo de ingesta termina en error (también "abandonado", que marca claim_job), su archivo
--    no puede seguir en curso. El worker ya marca el archivo antes que el trabajo: ahí no cambia nada.
-- ---------------------------------------------------------------------------
create function public.jobs_close_upload() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.uploads
  set status = 'error', error_code = coalesce(new.last_error_code, 'abandonado'), processed_at = now()
  where id = new.upload_id and status in ('recibido', 'procesando');
  return null;
end $$;
revoke all on function public.jobs_close_upload() from public, anon, authenticated;

create trigger jobs_close_upload after update of status on public.jobs
  for each row when (new.kind = 'ingest' and new.status = 'error' and old.status is distinct from 'error')
  execute function public.jobs_close_upload();

-- Los que ya se quedaron así antes de esta migración.
update public.uploads u set status = 'error', error_code = 'abandonado', processed_at = now()
where u.status in ('recibido', 'procesando')
  and exists (select 1 from public.jobs j where j.upload_id = u.id and j.kind = 'ingest' and j.status = 'error')
  and not exists (select 1 from public.jobs j where j.upload_id = u.id and j.status in ('pendiente', 'en_curso'));

-- ---------------------------------------------------------------------------
-- 3. Un intento fallido no bloquea volver a subir el mismo archivo (la API ya lo permitía; el índice no).
-- ---------------------------------------------------------------------------
drop index public.uploads_owner_sha256;
create unique index uploads_owner_sha256 on public.uploads (owner_id, sha256)
  where sha256 is not null and status <> 'error';

-- ---------------------------------------------------------------------------
-- 4a. Límites por cuenta. EI431: demasiados archivos a la vez; EI432: máximo de la cuenta.
-- ---------------------------------------------------------------------------
create function public.uploads_limits() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.uploads u
      where u.owner_id = new.owner_id
        and (u.status in ('recibido', 'procesando')
             or (u.status = 'pendiente' and u.created_at > now() - interval '2 hours'))) >= 50 then
    raise exception 'demasiados archivos en proceso' using errcode = 'EI431';
  end if;
  if (select count(*) from public.uploads u where u.owner_id = new.owner_id) >= 2000 then
    raise exception 'máximo de archivos' using errcode = 'EI432';
  end if;
  return new;
end $$;
create trigger uploads_limits before insert on public.uploads
  for each row execute function public.uploads_limits();

create function public.courses_limits() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.courses c where c.owner_id = new.owner_id) >= 200 then
    raise exception 'máximo de materias' using errcode = 'EI432';
  end if;
  return new;
end $$;
create trigger courses_limits before insert on public.courses
  for each row execute function public.courses_limits();
revoke all on function public.uploads_limits(), public.courses_limits() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4b. Objetos sin fila que los use: la URL de subida vale 2 h y puede dejar un objeto después de
--     procesar o borrar el archivo (espacio fuera de la cuota), y borrar una cuenta quita las filas pero
--     no los originales. Los borra la limpieza del worker por la API de almacenamiento.
-- ---------------------------------------------------------------------------
create function public.orphan_objects(p_bucket text, p_limit integer default 200) returns setof text
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = p_bucket
    and case p_bucket
      when 'material-staging' then o.created_at < now() - interval '3 hours' and not exists (
        select 1 from public.uploads u where u.object_key = o.name
          and u.status in ('pendiente', 'recibido', 'procesando', 'cuarentena'))
      when 'material' then o.created_at < now() - interval '24 hours' and not exists (
        select 1 from public.uploads u where u.object_key = o.name)
      else false end
  order by o.created_at
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;
revoke all on function public.orphan_objects(text, integer) from public, anon, authenticated;
grant execute on function public.orphan_objects(text, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 5. Claves foráneas sin índice propio: al borrar una materia o un archivo, Postgres recorría las
--     tablas enteras una vez por fila borrada.
-- ---------------------------------------------------------------------------
create index reviews_item on public.reviews (study_item_id);
create index study_items_course on public.study_items (course_id);
create index study_items_topic on public.study_items (topic_id) where topic_id is not null;
create index chunks_course on public.chunks (course_id);
create index chunks_topic on public.chunks (topic_id) where topic_id is not null;
create index uploads_course on public.uploads (course_id);
create index topics_course on public.topics (course_id);
create index jobs_upload on public.jobs (upload_id) where upload_id is not null;
create index jobs_course on public.jobs (course_id) where course_id is not null;
create index study_plans_course on public.study_plans (course_id);
create index mock_exams_course on public.mock_exams (course_id);
create index mock_exams_job on public.mock_exams (job_id) where job_id is not null;
create index mock_attempts_exam on public.mock_attempts (mock_exam_id);
create index support_grants_upload on public.support_grants (upload_id);
