-- FU-03 · Materias, archivos subidos, texto por página, trozos con búsqueda y cola de trabajos.
-- Spec: docs/spec/cuentas-archivos (REQ-006, 007, 010-016, 018, 030). Diseño: design_docs/data_model.md.
-- Reversión: supabase/rollbacks/20261214060000_material.down.sql
--
-- Escrituras del estudiante: materias y temas directamente (RLS); archivos solo por las funciones
-- create_upload / mark_uploaded (cuota atómica, estado controlado). El texto, los trozos y los
-- trabajos solo los escribe el worker con la clave de servicio. El operador no tiene acceso
-- (REQ-007): no hay políticas para él en ninguna tabla ni en el almacenamiento.

-- ---------------------------------------------------------------------------
-- Límite por archivo: 50 MB mientras el proyecto de Supabase esté en el plan gratuito (decisión de
-- Diego, 2026-12-14; el plan gratuito no admite más). Al pasar a Pro, subir a 104857600 (100 MB de
-- REQ-011) aquí, en uploads.bytes, en create_upload y en MAX_UPLOAD_BYTES (web/lib y components).
-- Almacenamiento privado (REQ-013): dos buckets sin acceso público. Sin políticas en
-- storage.objects para anon/authenticated: todo acceso pasa por el servidor con URL firmada.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('material-staging', 'material-staging', false, 52428800, null),
  ('material', 'material', false, 52428800, null)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- ---------------------------------------------------------------------------
-- Materias (cursos).
-- ---------------------------------------------------------------------------
create table public.courses (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 1 and 120),
  subject_area text check (subject_area is null or char_length(subject_area) between 1 and 60),
  language     text not null default 'es' check (language ~ '^[a-z]{2}$'),
  created_at   timestamptz not null default now()
);

create index courses_owner_created on public.courses (owner_id, created_at desc);
alter table public.courses enable row level security;

create policy courses_select_own on public.courses for select to authenticated using (owner_id = auth.uid());
create policy courses_insert_own on public.courses for insert to authenticated with check (owner_id = auth.uid());
create policy courses_update_own on public.courses for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

revoke all on public.courses from anon, authenticated;
grant select on public.courses to authenticated;   -- borrar: solo por la API (borra también el almacenamiento)
grant insert (name, subject_area, language) on public.courses to authenticated;
grant update (name, subject_area, language) on public.courses to authenticated;

-- ---------------------------------------------------------------------------
-- Temas del curso (del sílabo o detectados). Los llena la generación; aquí solo la tabla.
-- ---------------------------------------------------------------------------
create table public.topics (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id  uuid not null references public.courses (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 200),
  position   integer not null default 0 check (position >= 0),
  created_at timestamptz not null default now()
);

create index topics_owner_course on public.topics (owner_id, course_id, position);
alter table public.topics enable row level security;

create policy topics_select_own on public.topics for select to authenticated using (owner_id = auth.uid());
create policy topics_insert_own on public.topics for insert to authenticated
  with check (owner_id = auth.uid()
    and exists (select 1 from public.courses c where c.id = course_id and c.owner_id = auth.uid()));
create policy topics_update_own on public.topics for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy topics_delete_own on public.topics for delete to authenticated using (owner_id = auth.uid());

revoke all on public.topics from anon, authenticated;
grant select, delete on public.topics to authenticated;
grant insert (course_id, name, position) on public.topics to authenticated;
grant update (name, position) on public.topics to authenticated;

-- ---------------------------------------------------------------------------
-- Archivos subidos (REQ-010..016, 030).
-- status: pendiente (reservado, esperando el archivo) → recibido → procesando → listo
--         | error | cuarentena | bloqueado (aviso de infracción, DU-03).
-- ---------------------------------------------------------------------------
create table public.uploads (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id          uuid not null references public.courses (id) on delete cascade,
  file_name          text not null check (char_length(file_name) between 1 and 255),
  object_key         text not null unique,
  mime               text,                                    -- detectado por contenido (REQ-010)
  bytes              bigint not null check (bytes between 1 and 52428800),   -- REQ-011
  sha256             text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  kind               text not null check (kind in ('apuntes', 'libro', 'silabo', 'examen', 'otro')),  -- REQ-012
  rights_declaration jsonb,                                   -- REQ-030
  status             text not null default 'pendiente' check (status in
                       ('pendiente', 'recibido', 'procesando', 'listo', 'error', 'cuarentena', 'bloqueado')),
  error_code         text check (error_code is null or error_code ~ '^[a-z_]{1,40}$'),
  pages              integer check (pages is null or pages >= 0),
  ocr_pages          integer not null default 0 check (ocr_pages >= 0),
  created_at         timestamptz not null default now(),
  processed_at       timestamptz,
  check (kind not in ('libro', 'examen') or (rights_declaration ->> 'accepted')::boolean is true)
);

create index uploads_owner_course_created on public.uploads (owner_id, course_id, created_at desc);
-- Deduplicación solo dentro de la misma cuenta (REQ-015).
create unique index uploads_owner_sha256 on public.uploads (owner_id, sha256) where sha256 is not null;

alter table public.uploads enable row level security;
create policy uploads_select_own on public.uploads for select to authenticated using (owner_id = auth.uid());

revoke all on public.uploads from anon, authenticated;
-- Sin delete directo: borrar el archivo exige borrar también el original del almacenamiento (REQ-016),
-- así que solo lo hace la API tras comprobar el dueño. Si no, la cuota se liberaría con el objeto vivo.
grant select on public.uploads to authenticated;

-- Las concesiones de soporte (FU-02) apuntan a un archivo concreto.
alter table public.support_grants
  add constraint support_grants_upload_fk foreign key (upload_id) references public.uploads (id) on delete cascade;

-- ---------------------------------------------------------------------------
-- Texto extraído, una fila por página (REQ-016 lo borra en cascada con el archivo).
-- ---------------------------------------------------------------------------
create table public.upload_texts (
  upload_id uuid not null references public.uploads (id) on delete cascade,
  page      integer not null check (page >= 1),
  owner_id  uuid not null references auth.users (id) on delete cascade,
  content   text not null,
  source    text not null default 'text' check (source in ('text', 'ocr')),
  primary key (upload_id, page)
);

create index upload_texts_owner on public.upload_texts (owner_id, upload_id);
alter table public.upload_texts enable row level security;
create policy upload_texts_select_own on public.upload_texts for select to authenticated using (owner_id = auth.uid());
revoke all on public.upload_texts from anon, authenticated;
grant select on public.upload_texts to authenticated;

-- ---------------------------------------------------------------------------
-- Trozos para búsqueda de texto completo en español y para citar (archivo + páginas).
-- La columna embedding llega cuando se elija proveedor de embeddings (P-014).
-- ---------------------------------------------------------------------------
create table public.chunks (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  course_id   uuid not null references public.courses (id) on delete cascade,
  upload_id   uuid not null references public.uploads (id) on delete cascade,
  topic_id    uuid references public.topics (id) on delete set null,
  chunk_index integer not null check (chunk_index >= 0),
  page_start  integer not null check (page_start >= 1),
  page_end    integer not null,
  content     text not null check (char_length(content) between 1 and 20000),
  fts         tsvector generated always as (to_tsvector('spanish', content)) stored,
  created_at  timestamptz not null default now(),
  check (page_end >= page_start),
  unique (upload_id, chunk_index)
);

create index chunks_owner_upload on public.chunks (owner_id, upload_id);
create index chunks_owner_course on public.chunks (owner_id, course_id);
create index chunks_fts on public.chunks using gin (fts);

alter table public.chunks enable row level security;
create policy chunks_select_own on public.chunks for select to authenticated using (owner_id = auth.uid());
revoke all on public.chunks from anon, authenticated;
grant select on public.chunks to authenticated;
grant update (topic_id) on public.chunks to authenticated;
create policy chunks_update_topic_own on public.chunks for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and (topic_id is null or exists (
    select 1 from public.topics t where t.id = topic_id and t.owner_id = auth.uid() and t.course_id = chunks.course_id)));

-- ---------------------------------------------------------------------------
-- Cola simple de trabajos (ingesta; la generación puede añadir su kind).
-- last_error_code nunca lleva contenido.
-- ---------------------------------------------------------------------------
create table public.jobs (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references auth.users (id) on delete cascade,
  kind            text not null check (kind in ('ingest')),
  upload_id       uuid references public.uploads (id) on delete cascade,
  status          text not null default 'pendiente' check (status in ('pendiente', 'en_curso', 'hecho', 'error')),
  progress        smallint not null default 0 check (progress between 0 and 100),
  attempts        integer not null default 0 check (attempts >= 0),
  last_error_code text check (last_error_code is null or last_error_code ~ '^[a-z_]{1,40}$'),
  run_after       timestamptz not null default now(),
  locked_at       timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index jobs_status_run_after on public.jobs (status, run_after);
create index jobs_owner on public.jobs (owner_id, created_at desc);

alter table public.jobs enable row level security;
create policy jobs_select_own on public.jobs for select to authenticated using (owner_id = auth.uid());
revoke all on public.jobs from anon, authenticated;
grant select on public.jobs to authenticated;

-- ---------------------------------------------------------------------------
-- Cuota (REQ-011): 1 GB en el plan gratuito. Cuentan los archivos que ocupan espacio; una
-- reserva sin archivo deja de contar a las 2 h (la URL de subida caduca) y se limpia en 24 h.
-- ---------------------------------------------------------------------------
create function public.quota_bytes(p_owner uuid) returns bigint
language sql immutable as $$ select 1073741824::bigint $$;

create function public.storage_used(p_owner uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(u.bytes), 0)::bigint from public.uploads u
  where u.owner_id = p_owner
    and u.status <> 'error'
    and not (u.status = 'pendiente' and u.created_at < now() - interval '2 hours');
$$;

-- Uso de la cuenta de la sesión actual.
create function public.my_storage() returns table (used_bytes bigint, quota_bytes bigint)
language sql stable security definer set search_path = '' as $$
  select public.storage_used(auth.uid()), public.quota_bytes(auth.uid()) where auth.uid() is not null;
$$;

-- Reserva un archivo: comprueba materia, tamaño, tipo y cuota de forma atómica (bloqueo por cuenta).
-- Errores con SQLSTATE propios que la API traduce: EI404 materia ajena o inexistente, EI413 tamaño,
-- EI422 datos inválidos o falta la declaración de derechos, EI429 cuota llena.
create function public.create_upload(
  p_course_id uuid, p_file_name text, p_bytes bigint, p_kind text, p_rights_accepted boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_id uuid := gen_random_uuid();
  v_rights jsonb;
begin
  if v_owner is null then
    raise exception 'sesión requerida' using errcode = '42501';
  end if;
  if not exists (select 1 from public.courses c where c.id = p_course_id and c.owner_id = v_owner) then
    raise exception 'materia no encontrada' using errcode = 'EI404';
  end if;
  if p_bytes is null or p_bytes < 1 or p_bytes > 52428800 then
    raise exception 'el archivo supera 50 MB' using errcode = 'EI413';
  end if;
  if p_kind is null or p_kind not in ('apuntes', 'libro', 'silabo', 'examen', 'otro')
     or p_file_name is null or char_length(p_file_name) not between 1 and 255 then
    raise exception 'datos inválidos' using errcode = 'EI422';
  end if;
  if p_kind in ('libro', 'examen') then
    if p_rights_accepted is not true then
      raise exception 'falta la declaración de acceso legítimo' using errcode = 'EI422';
    end if;
    v_rights := jsonb_build_object('accepted', true, 'version', '2026-12', 'at', now());
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_owner::text, 3));
  if public.storage_used(v_owner) + p_bytes > public.quota_bytes(v_owner) then
    raise exception 'cuota llena' using errcode = 'EI429';
  end if;

  insert into public.uploads (id, owner_id, course_id, file_name, object_key, bytes, kind, rights_declaration)
  values (v_id, v_owner, p_course_id, p_file_name, v_owner::text || '/' || v_id::text, p_bytes, p_kind, v_rights);
  return v_id;
end $$;

-- El navegador terminó de subir a staging: pasa a recibido y encola la ingesta. Devuelve el job.
create function public.mark_uploaded(p_upload_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_job uuid;
begin
  if v_owner is null then
    raise exception 'sesión requerida' using errcode = '42501';
  end if;
  -- Una reserva de más de 2 h ya no cuenta para la cuota (storage_used): no se puede completar.
  if exists (select 1 from public.uploads where id = p_upload_id and owner_id = v_owner
             and status = 'pendiente' and created_at < now() - interval '2 hours') then
    raise exception 'la subida caducó' using errcode = 'EI410';
  end if;
  update public.uploads set status = 'recibido'
  where id = p_upload_id and owner_id = v_owner and status = 'pendiente';
  if not found then
    if exists (select 1 from public.uploads where id = p_upload_id and owner_id = v_owner) then
      raise exception 'el archivo ya se recibió' using errcode = 'EI409';
    end if;
    raise exception 'archivo no encontrado' using errcode = 'EI404';
  end if;
  insert into public.jobs (owner_id, kind, upload_id) values (v_owner, 'ingest', p_upload_id)
  returning id into v_job;
  return v_job;
end $$;

-- Toma el siguiente trabajo (solo el worker). Un trabajo en curso abandonado > 15 min se retoma.
create function public.claim_job() returns setof public.jobs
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

-- Búsqueda de texto completo en el material de una materia (RLS: solo lo propio). El fragmento
-- marca los términos con U+E000 y U+E001 (uso privado: no aparecen en el texto); la API los convierte.
create function public.search_chunks(p_course_id uuid, p_query text, p_limit integer default 20)
returns table (chunk_id uuid, upload_id uuid, page_start integer, page_end integer, rank real, snippet text)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.upload_id, c.page_start, c.page_end, ts_rank(c.fts, q) as rank,
         ts_headline('spanish', c.content, q, 'MaxFragments=2, MaxWords=30, MinWords=8, StartSel=, StopSel=')
  from public.chunks c, websearch_to_tsquery('spanish', p_query) q
  where c.course_id = p_course_id and c.owner_id = auth.uid() and c.fts @@ q
  order by rank desc, c.upload_id, c.chunk_index
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

revoke all on function public.quota_bytes(uuid) from public;
revoke all on function public.storage_used(uuid) from public;
revoke all on function public.my_storage() from public;
revoke all on function public.create_upload(uuid, text, bigint, text, boolean) from public;
revoke all on function public.mark_uploaded(uuid) from public;
revoke all on function public.claim_job() from public;
revoke all on function public.search_chunks(uuid, text, integer) from public;
grant execute on function public.my_storage() to authenticated;
grant execute on function public.create_upload(uuid, text, bigint, text, boolean) to authenticated;
grant execute on function public.mark_uploaded(uuid) to authenticated;
grant execute on function public.search_chunks(uuid, text, integer) to authenticated;
grant execute on function public.claim_job(), public.storage_used(uuid), public.quota_bytes(uuid) to service_role;
grant all on public.courses, public.topics, public.uploads, public.upload_texts, public.chunks, public.jobs to service_role;

-- Una concesión de soporte solo puede apuntar a un archivo propio (REQ-007).
drop policy support_grants_insert_own on public.support_grants;
create policy support_grants_insert_own on public.support_grants
  for insert to authenticated
  with check (owner_id = auth.uid()
    and exists (select 1 from public.uploads u where u.id = upload_id and u.owner_id = auth.uid()));
