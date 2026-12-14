-- Preferencias de estudio (una fila por cuenta) y fecha de examen por curso.
-- Las preferencias son opciones cerradas: entran al prompt como texto fijo del servidor, nunca texto libre.
-- Reversión: supabase/rollbacks/20261214150000_preferencias.down.sql

create table public.study_preferences (
  owner_id     uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  difficulty   text not null default 'automatico' check (difficulty in ('automatico', 'basico', 'intermedio', 'avanzado')),
  answer_style text not null default 'equilibrado' check (answer_style in ('breve', 'equilibrado', 'detallado')),
  focus        text not null default 'equilibrado' check (focus in ('equilibrado', 'memorizar', 'comprender', 'aplicar')),
  daily_cards  smallint not null default 30 check (daily_cards between 5 and 100),
  updated_at   timestamptz not null default now()
);
alter table public.study_preferences enable row level security;

create policy study_preferences_select_own on public.study_preferences for select to authenticated
  using (owner_id = auth.uid());
create policy study_preferences_insert_own on public.study_preferences for insert to authenticated
  with check (owner_id = auth.uid());
create policy study_preferences_update_own on public.study_preferences for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

revoke all on public.study_preferences from anon, authenticated;
grant select, insert, update on public.study_preferences to authenticated;
grant select on public.study_preferences to service_role;

alter table public.courses add column exam_date date;
grant update (exam_date) on public.courses to authenticated;
