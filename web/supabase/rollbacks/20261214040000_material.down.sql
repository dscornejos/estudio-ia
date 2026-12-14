-- Revierte 20261214040000_material.sql (borra materias, archivos, texto, trozos y trabajos).
-- Los objetos de los buckets se borran aparte con la API de almacenamiento antes de quitar los buckets.
drop policy if exists support_grants_insert_own on public.support_grants;
create policy support_grants_insert_own on public.support_grants
  for insert to authenticated with check (owner_id = auth.uid());
drop function if exists public.search_chunks(uuid, text, integer);
drop function if exists public.claim_job();
drop function if exists public.mark_uploaded(uuid);
drop function if exists public.create_upload(uuid, text, bigint, text, boolean);
drop function if exists public.my_storage();
drop function if exists public.storage_used(uuid);
drop function if exists public.quota_bytes(uuid);
drop table if exists public.jobs;
drop table if exists public.chunks;
drop table if exists public.upload_texts;
alter table if exists public.support_grants drop constraint if exists support_grants_upload_fk;
drop table if exists public.uploads;
drop table if exists public.topics;
drop table if exists public.courses;
delete from storage.buckets where id in ('material', 'material-staging');
