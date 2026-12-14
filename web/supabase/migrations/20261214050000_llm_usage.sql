-- FU-04 · Consumo de tokens de la pasarela LLM por cuenta y propósito. Sin contenido (REQ-045).
-- Reversión: supabase/rollbacks/20261214050000_llm_usage.down.sql
create table public.llm_usage (
  id            bigint generated always as identity primary key,
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  purpose       text not null check (purpose in ('classify', 'generate', 'mock')),
  model         text not null check (char_length(model) between 1 and 100),
  input_tokens  integer not null check (input_tokens between 0 and 10000000),
  output_tokens integer not null check (output_tokens between 0 and 10000000),
  at            timestamptz not null default now()
);

create index llm_usage_owner_at on public.llm_usage (owner_id, at desc);

alter table public.llm_usage enable row level security;

create policy llm_usage_select_own on public.llm_usage
  for select to authenticated using (owner_id = auth.uid());

-- Solo se inserta a nombre propio; nunca se edita ni se borra desde la app (alimenta el tope de gasto).
create policy llm_usage_insert_own on public.llm_usage
  for insert to authenticated with check (owner_id = auth.uid());

revoke all on public.llm_usage from anon, authenticated;
grant select on public.llm_usage to authenticated;
grant insert (purpose, model, input_tokens, output_tokens) on public.llm_usage to authenticated;

-- Tokens gastados por la cuenta actual en el mes calendario en curso (UTC).
create function public.llm_tokens_this_month()
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(sum(input_tokens::bigint + output_tokens::bigint), 0)::bigint
  from public.llm_usage
  where owner_id = auth.uid()
    and at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc';
$$;

revoke all on function public.llm_tokens_this_month() from public, anon;
grant execute on function public.llm_tokens_this_month() to authenticated;
