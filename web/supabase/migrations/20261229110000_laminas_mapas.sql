-- Láminas para tapar partes de una imagen y mapas conceptuales. Plan: planning/tecnicas.md.
-- Reversión: supabase/rollbacks/20261229110000_laminas_mapas.down.sql

-- ---------------------------------------------------------------------------
-- Imágenes de las láminas: bucket privado aparte, sin políticas (solo entra el servidor). El navegador
-- las reduce antes de subirlas, por eso el tope es bajo.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('laminas', 'laminas', false, 3145728, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table public.diagrams (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users (id) on delete cascade,
  course_id  uuid not null references public.courses (id) on delete cascade,
  topic_id   uuid references public.topics (id) on delete set null,
  -- De qué archivo del material salió; al borrarlo se borra también la lámina, que es una copia (REQ-016).
  upload_id  uuid references public.uploads (id) on delete cascade,
  page       integer check (page >= 1),
  title      text not null check (char_length(btrim(title)) between 1 and 120),
  object_key text not null unique,
  bytes      integer not null check (bytes between 1 and 3145728),
  width      integer not null check (width between 1 and 4000),
  height     integer not null check (height between 1 and 4000),
  -- [{id, x, y, w, h, label}]: medidas de 0 a 1 respecto a la imagen.
  regions    jsonb not null default '[]'::jsonb check (jsonb_typeof(regions) = 'array' and jsonb_array_length(regions) <= 80 and pg_column_size(regions) <= 65536),
  -- {id de la región: {score, at}}: cómo salió la última vez.
  progress   jsonb not null default '{}'::jsonb check (jsonb_typeof(progress) = 'object' and pg_column_size(progress) <= 65536),
  practiced_at timestamptz,
  created_at timestamptz not null default now()
);
create index diagrams_owner on public.diagrams (owner_id);
create index diagrams_course on public.diagrams (course_id, created_at desc);
create index diagrams_topic on public.diagrams (topic_id) where topic_id is not null;
create index diagrams_upload on public.diagrams (upload_id) where upload_id is not null;

create table public.concept_maps (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id  uuid not null references public.courses (id) on delete cascade,
  topic_id   uuid references public.topics (id) on delete set null,
  title      text not null check (char_length(btrim(title)) between 1 and 120),
  -- [{id, text, x?, y?}] y [{id, from, to, text}]. x e y solo si se movió a mano.
  nodes      jsonb not null default '[]'::jsonb check (jsonb_typeof(nodes) = 'array' and jsonb_array_length(nodes) <= 60 and pg_column_size(nodes) <= 65536),
  links      jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 120 and pg_column_size(links) <= 65536),
  last_score numeric(4, 3) check (last_score between 0 and 1),
  practiced_at timestamptz,
  created_at timestamptz not null default now()
);
create index concept_maps_owner on public.concept_maps (owner_id);
create index concept_maps_course on public.concept_maps (course_id, created_at desc);
create index concept_maps_topic on public.concept_maps (topic_id) where topic_id is not null;

alter table public.diagrams enable row level security;
alter table public.concept_maps enable row level security;

create policy diagrams_select_own on public.diagrams for select to authenticated using (owner_id = auth.uid());
create policy diagrams_update_own on public.diagrams for update to authenticated using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and (topic_id is null or exists (
    select 1 from public.topics t where t.id = topic_id and t.owner_id = auth.uid() and t.course_id = diagrams.course_id)));
create policy concept_maps_select_own on public.concept_maps for select to authenticated using (owner_id = auth.uid());
create policy concept_maps_insert_own on public.concept_maps for insert to authenticated
  with check (owner_id = auth.uid()
    and exists (select 1 from public.courses c where c.id = course_id and c.owner_id = auth.uid())
    and (topic_id is null or exists (
      select 1 from public.topics t where t.id = topic_id and t.owner_id = auth.uid() and t.course_id = concept_maps.course_id)));
create policy concept_maps_update_own on public.concept_maps for update to authenticated using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and (topic_id is null or exists (
    select 1 from public.topics t where t.id = topic_id and t.owner_id = auth.uid() and t.course_id = concept_maps.course_id)));
create policy concept_maps_delete_own on public.concept_maps for delete to authenticated using (owner_id = auth.uid());

revoke all on public.diagrams, public.concept_maps from anon, authenticated;
-- Láminas: crear solo con create_diagram() (cuota) y borrar solo por la API (borra también la imagen).
grant select, update (title, topic_id, regions, progress, practiced_at) on public.diagrams to authenticated;
grant select, delete, insert (course_id, topic_id, title, nodes, links),
  update (title, topic_id, nodes, links, last_score, practiced_at) on public.concept_maps to authenticated;
grant select, insert, update, delete on public.diagrams, public.concept_maps to service_role;

-- ---------------------------------------------------------------------------
-- Las imágenes cuentan para el espacio de la cuenta.
-- ---------------------------------------------------------------------------
create or replace function public.storage_used(p_owner uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select (coalesce((select sum(u.bytes) from public.uploads u
    where u.owner_id = p_owner
      and u.status <> 'error'
      and not (u.status = 'pendiente' and u.created_at < now() - interval '2 hours')), 0)
    + coalesce((select sum(d.bytes) from public.diagrams d where d.owner_id = p_owner), 0))::bigint;
$$;

-- Reserva la fila; el servidor sube después la imagen a object_key y, si falla, borra la fila.
create function public.create_diagram(
  p_course_id uuid, p_topic_id uuid, p_upload_id uuid, p_page integer, p_title text,
  p_bytes integer, p_width integer, p_height integer, p_regions jsonb default '[]'::jsonb) returns public.diagrams
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_id uuid := gen_random_uuid();
  v_row public.diagrams;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if not exists (select 1 from public.courses where id = p_course_id and owner_id = v_owner)
     or (p_topic_id is not null and not exists (
       select 1 from public.topics where id = p_topic_id and owner_id = v_owner and course_id = p_course_id))
     or (p_upload_id is not null and not exists (
       select 1 from public.uploads where id = p_upload_id and owner_id = v_owner and course_id = p_course_id and status = 'listo')) then
    raise exception 'materia, tema o archivo no encontrado' using errcode = 'EI404';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text, 3));
  if public.storage_used(v_owner) + coalesce(p_bytes, 0) > public.quota_bytes(v_owner) then
    raise exception 'cuota llena' using errcode = 'EI429';
  end if;
  begin
    insert into public.diagrams (id, owner_id, course_id, topic_id, upload_id, page, title, object_key, bytes, width, height, regions)
    values (v_id, v_owner, p_course_id, p_topic_id, p_upload_id, p_page, btrim(p_title), v_owner::text || '/' || v_id::text, p_bytes, p_width, p_height, p_regions)
    returning * into v_row;
  exception when check_violation or not_null_violation or invalid_parameter_value then
    raise exception 'datos inválidos' using errcode = 'EI422';
  end;
  return v_row;
end $$;
revoke all on function public.create_diagram(uuid, uuid, uuid, integer, text, integer, integer, integer, jsonb) from public, anon, authenticated;
grant execute on function public.create_diagram(uuid, uuid, uuid, integer, text, integer, integer, integer, jsonb) to authenticated;

-- Tope por cuenta, como en materias y archivos (EI432).
create function public.study_boards_limits() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  execute format('select count(*) from public.%I where owner_id = $1', tg_table_name) into v_count using new.owner_id;
  if v_count >= 500 then raise exception 'máximo de la cuenta' using errcode = 'EI432'; end if;
  return new;
end $$;
revoke all on function public.study_boards_limits() from public, anon, authenticated;
create trigger diagrams_limits before insert on public.diagrams for each row execute function public.study_boards_limits();
create trigger concept_maps_limits before insert on public.concept_maps for each row execute function public.study_boards_limits();

-- ---------------------------------------------------------------------------
-- Imágenes sin lámina que las use (cuenta o archivo borrado, subida a medias).
-- ---------------------------------------------------------------------------
create or replace function public.orphan_objects(p_bucket text, p_limit integer default 200) returns setof text
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = p_bucket
    and case p_bucket
      when 'material-staging' then o.created_at < now() - interval '3 hours' and not exists (
        select 1 from public.uploads u where u.object_key = o.name
          and u.status in ('pendiente', 'recibido', 'procesando', 'cuarentena'))
      when 'material' then o.created_at < now() - interval '24 hours' and not exists (
        select 1 from public.uploads u where u.object_key = o.name)
      when 'laminas' then o.created_at < now() - interval '1 hour' and not exists (
        select 1 from public.diagrams d where d.object_key = o.name)
      else false end
  order by o.created_at
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;
