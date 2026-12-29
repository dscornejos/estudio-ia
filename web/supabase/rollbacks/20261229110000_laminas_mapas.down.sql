-- Revierte 20261229110000_laminas_mapas.sql. Se pierden las láminas y los mapas conceptuales.
-- Vaciar antes el bucket «laminas» por la API de almacenamiento: borrar su fila no borra los archivos.
create or replace function public.storage_used(p_owner uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(u.bytes), 0)::bigint from public.uploads u
  where u.owner_id = p_owner
    and u.status <> 'error'
    and not (u.status = 'pendiente' and u.created_at < now() - interval '2 hours');
$$;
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
      else false end
  order by o.created_at
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;
drop function if exists public.create_diagram(uuid, uuid, uuid, integer, text, integer, integer, integer, jsonb);
drop table if exists public.diagrams;
drop table if exists public.concept_maps;
drop function if exists public.study_boards_limits();
