-- FU-02 · Cuentas, consentimientos, roles, concesiones de soporte y auditoría.
-- Spec: docs/spec/cuentas-archivos (REQ-001..008, 040, 042, 045, 048).
-- Reversión: supabase/rollbacks/20261214030000_cuentas.down.sql

-- ---------------------------------------------------------------------------
-- Perfiles: un registro por cuenta de auth.users. El correo vive solo en auth.users.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  display_name     text not null check (char_length(display_name) between 1 and 60),
  age_confirmed_16 boolean not null check (age_confirmed_16),          -- REQ-002
  country          text not null default 'PE' check (country ~ '^[A-Z]{2}$'),
  role             text not null default 'estudiante'
                     check (role in ('estudiante', 'operador')),       -- REQ-006
  last_active_at   timestamptz not null default now(),
  deleted_at       timestamptz,
  created_at       timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());

-- Solo nombre y país son editables por su dueño; el rol nunca (REQ-043, REQ-006).
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, country) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Consentimientos versionados (REQ-003, REQ-043). Historial de solo inserción:
-- retirar un consentimiento es una fila nueva con granted = false.
-- ---------------------------------------------------------------------------
create table public.consents (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  purpose     text not null check (purpose in ('terms', 'privacy', 'product_emails')),
  doc_version text not null check (char_length(doc_version) between 1 and 20),
  granted     boolean not null,
  at          timestamptz not null default now()
);

create index consents_owner_purpose_at on public.consents (owner_id, purpose, at desc);

alter table public.consents enable row level security;

create policy consents_select_own on public.consents
  for select to authenticated using (owner_id = auth.uid());

-- Los consentimientos necesarios (terms, privacy) no se retiran desde la app:
-- retirarlos equivale a borrar la cuenta (DU-02).
create policy consents_insert_own_optional on public.consents
  for insert to authenticated
  with check (owner_id = auth.uid() and purpose = 'product_emails');

revoke all on public.consents from anon, authenticated;
grant select, insert on public.consents to authenticated;

-- Estado vigente de cada consentimiento.
create view public.current_consents with (security_invoker = true) as
  select distinct on (owner_id, purpose) owner_id, purpose, doc_version, granted, at
  from public.consents
  order by owner_id, purpose, at desc;

grant select on public.current_consents to authenticated;

-- ---------------------------------------------------------------------------
-- Concesiones de soporte (REQ-007): la persona da acceso a un archivo concreto
-- por 72 h y puede revocarlo. La tabla de archivos llega en DU-01.
-- ---------------------------------------------------------------------------
create table public.support_grants (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users (id) on delete cascade default auth.uid(),
  upload_id  uuid not null,
  reason     text not null check (char_length(reason) between 1 and 500),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '72 hours',
  revoked_at timestamptz,
  check (expires_at <= created_at + interval '72 hours')
);

create index support_grants_owner on public.support_grants (owner_id, upload_id);

alter table public.support_grants enable row level security;

create policy support_grants_select_own on public.support_grants
  for select to authenticated using (owner_id = auth.uid());
create policy support_grants_insert_own on public.support_grants
  for insert to authenticated with check (owner_id = auth.uid());
create policy support_grants_revoke_own on public.support_grants
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

revoke all on public.support_grants from anon, authenticated;
grant select, insert (upload_id, reason) on public.support_grants to authenticated;
grant update (revoked_at) on public.support_grants to authenticated;

-- ---------------------------------------------------------------------------
-- Auditoría de solo inserción (REQ-048). Nadie la lee ni escribe directamente:
-- se escribe con public.audit() y solo la seudonimización de REQ-042 la modifica.
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id       bigint generated always as identity primary key,
  actor_id uuid,
  owner_id uuid,
  action   text not null check (action in (
             'signup', 'login', 'logout', 'password_change', 'password_reset_request',
             'email_change', 'profile_update', 'consent_change',
             'support_grant', 'support_revoke', 'operator_access',
             'export_request', 'account_delete')),
  at       timestamptz not null default now()
);

create index audit_log_owner_at on public.audit_log (owner_id, at desc);

alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;

create function public.audit_log_immutable() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'audit_log es de solo inserción' using errcode = '42501';
  end if;
  -- Única modificación permitida: seudonimizar (quitar actor y dueño) al borrar la cuenta.
  if new.id is distinct from old.id or new.action is distinct from old.action
     or new.at is distinct from old.at
     or (new.actor_id is not null and new.actor_id is distinct from old.actor_id)
     or (new.owner_id is not null and new.owner_id is distinct from old.owner_id) then
    raise exception 'audit_log es de solo inserción' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger audit_log_immutable
  before update or delete on public.audit_log
  for each row execute function public.audit_log_immutable();

-- Registra una acción de la sesión actual sobre su propia cuenta.
create function public.audit(p_action text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'sesión requerida' using errcode = '42501';
  end if;
  if p_action in ('operator_access', 'signup') then
    raise exception 'acción no permitida' using errcode = '42501';
  end if;
  insert into public.audit_log (actor_id, owner_id, action)
  values (auth.uid(), auth.uid(), p_action);
end $$;

revoke all on function public.audit(text) from public;
grant execute on function public.audit(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Rol de operador: exige segundo factor en la sesión (REQ-007).
-- ---------------------------------------------------------------------------
create function public.is_operator() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'operador' and p.deleted_at is null
  ) and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;

revoke all on function public.is_operator() from public;
grant execute on function public.is_operator() to authenticated;

-- ---------------------------------------------------------------------------
-- Alta: al crear el usuario de auth se crean su perfil y sus consentimientos
-- a partir de los metadatos del registro. Si falta la declaración de edad o un
-- consentimiento necesario, el alta entera se revierte y no queda rastro.
-- ---------------------------------------------------------------------------
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name text := nullif(btrim(coalesce(meta ->> 'display_name', meta ->> 'full_name', '')), '');
  v_terms text := meta ->> 'terms_version';
  v_privacy text := meta ->> 'privacy_version';
begin
  if coalesce((meta ->> 'age_confirmed_16')::boolean, false) is not true then
    raise exception 'registro rechazado' using errcode = '23514';
  end if;
  if v_terms is null or v_privacy is null then
    raise exception 'registro rechazado' using errcode = '23514';
  end if;

  insert into public.profiles (id, display_name, age_confirmed_16)
  values (new.id, coalesce(left(v_name, 60), 'Estudiante'), true);

  insert into public.consents (owner_id, purpose, doc_version, granted) values
    (new.id, 'terms', v_terms, true),
    (new.id, 'privacy', v_privacy, true),
    (new.id, 'product_emails', v_privacy,
       coalesce((meta ->> 'product_emails')::boolean, false));

  insert into public.audit_log (actor_id, owner_id, action) values (new.id, new.id, 'signup');
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Límite de intentos de inicio de sesión (REQ-005): 5 fallos por par
-- (IP, cuenta) en 15 min y 50 por IP. La clave llega ya resumida (hash), nunca
-- la IP ni el correo en claro.
-- ---------------------------------------------------------------------------
create table public.login_attempts (
  key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  scope    text not null check (scope in ('pair', 'ip')),
  at       timestamptz not null default now()
);

create index login_attempts_key_at on public.login_attempts (key_hash, scope, at desc);
alter table public.login_attempts enable row level security;
revoke all on public.login_attempts from anon, authenticated;

-- Devuelve los segundos que hay que esperar (0 si se puede intentar).
create function public.login_retry_after(p_pair text, p_ip text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_window interval := interval '15 minutes';
  v_oldest timestamptz;
begin
  delete from public.login_attempts where at < now() - v_window;

  select min(at) into v_oldest from (
    select at from public.login_attempts
    where key_hash = p_pair and scope = 'pair' and at > now() - v_window
    order by at desc limit 5) t
  having count(*) >= 5;
  if v_oldest is null then
    select min(at) into v_oldest from (
      select at from public.login_attempts
      where key_hash = p_ip and scope = 'ip' and at > now() - v_window
      order by at desc limit 50) t
    having count(*) >= 50;
  end if;

  if v_oldest is null then
    return 0;
  end if;
  return greatest(1, ceil(extract(epoch from (v_oldest + v_window - now())))::integer);
end $$;

create function public.login_failed(p_pair text, p_ip text) returns void
language sql security definer set search_path = '' as $$
  insert into public.login_attempts (key_hash, scope) values (p_pair, 'pair'), (p_ip, 'ip');
$$;

revoke all on function public.login_retry_after(text, text) from public;
revoke all on function public.login_failed(text, text) from public;
grant execute on function public.login_retry_after(text, text) to anon, authenticated;
grant execute on function public.login_failed(text, text) to anon, authenticated;
