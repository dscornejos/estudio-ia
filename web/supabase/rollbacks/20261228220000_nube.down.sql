-- Revierte 20261228220000_nube.sql. Vuelve a abrir el registro.
drop trigger if exists check_signup_allowed on auth.users;
drop function if exists public.check_signup_allowed();
drop table if exists public.signup_allowlist;
drop table if exists public.job_llm_responses;
