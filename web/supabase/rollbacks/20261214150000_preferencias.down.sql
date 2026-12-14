-- Revierte 20261214150000_preferencias.sql. Borra las preferencias y fechas de examen guardadas.
alter table public.courses drop column if exists exam_date;
drop table if exists public.study_preferences;
