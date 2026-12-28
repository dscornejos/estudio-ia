-- Revierte 20261229010000_tecnicas.sql. Se pierden las fichas de tema y el registro de sesiones.
drop function if exists public.enqueue_sheet(uuid, uuid);
drop trigger if exists topic_sheets_upload_gone on public.uploads;
drop function if exists public.topic_sheets_upload_gone();
drop table if exists public.topic_sheets;
drop function if exists public.record_technique(uuid, text, uuid, numeric, integer, integer, jsonb);
drop table if exists public.technique_sessions;
delete from public.jobs where kind = 'sheet';
alter table public.jobs drop constraint jobs_kind_check;
alter table public.jobs
  add constraint jobs_kind_check check (kind in ('ingest', 'plan', 'flashcards', 'exercises', 'mock'));
