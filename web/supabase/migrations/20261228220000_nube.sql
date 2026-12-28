-- App en la nube sin worker aparte: respuestas del modelo de un trabajo a medias y registro cerrado.
-- Reversión: supabase/rollbacks/20261228220000_nube.down.sql

-- Respuestas ya recibidas de un trabajo que se hace por tramos (lib/llm/resumable.ts). Contienen texto
-- derivado del material: solo las lee la clave de servicio y se borran al terminar el trabajo.
create table public.job_llm_responses (
  job_id       uuid not null references public.jobs (id) on delete cascade,
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  data         jsonb not null,
  created_at   timestamptz not null default now(),
  primary key (job_id, request_hash)
);
alter table public.job_llm_responses enable row level security;
revoke all on public.job_llm_responses from anon, authenticated;
grant select, insert, update, delete on public.job_llm_responses to service_role;

-- Registro cerrado: si la lista tiene alguna fila, solo se pueden crear cuentas cuyo correo (en
-- minúsculas, resumido con SHA-256) esté en ella. Vacía = registro abierto (desarrollo local).
create table public.signup_allowlist (
  email_hash text primary key check (email_hash ~ '^[0-9a-f]{64}$')
);
alter table public.signup_allowlist enable row level security;
revoke all on public.signup_allowlist from anon, authenticated;
grant select, insert, delete on public.signup_allowlist to service_role;

create function public.check_signup_allowed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.signup_allowlist)
     and not exists (
       select 1 from public.signup_allowlist
       where email_hash = encode(sha256(convert_to(lower(coalesce(new.email, '')), 'UTF8')), 'hex')) then
    raise exception 'registro cerrado' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.check_signup_allowed() from public, anon, authenticated;

create trigger check_signup_allowed
  before insert on auth.users
  for each row execute function public.check_signup_allowed();
