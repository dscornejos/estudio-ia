-- Revierte 20261230100000_respaldos.sql. No borra los respaldos ya guardados fuera de la base.
drop function if exists public.last_backup();
drop function if exists public.backup_snapshot();
drop table if exists public.backup_parts;
drop table if exists public.backup_runs;
