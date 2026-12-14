-- Revierte 20261214030000_cuentas.sql (borra datos de cuentas de la app; auth.users queda).
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();
drop function if exists public.login_failed(text, text);
drop function if exists public.login_retry_after(text, text);
drop table if exists public.login_attempts;
drop function if exists public.is_operator();
drop function if exists public.audit(text);
drop table if exists public.audit_log;
drop function if exists public.audit_log_immutable();
drop table if exists public.support_grants;
drop view if exists public.current_consents;
drop table if exists public.consents;
drop table if exists public.profiles;
