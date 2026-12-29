-- Topes de datos por cuenta (P-054). Los archivos ya tenían su cuota de 1 GB; faltaba lo que ocupa la base:
-- el texto extraído, las filas que solo se acumulan y dos campos sin tamaño máximo.
-- Los topes están muy por encima de un uso intenso: nadie que estudie debería verlos.
-- Reversión: supabase/rollbacks/20261229180000_topes.down.sql

-- ---------------------------------------------------------------------------
-- 1. Texto extraído de cada archivo, para sumar lo de la cuenta sin leer los textos.
--    Los topes (por archivo y por cuenta) los aplica la ingesta: web/lib/ingest/types.ts.
-- ---------------------------------------------------------------------------
alter table public.uploads add column text_chars integer not null default 0 check (text_chars >= 0);
update public.uploads u set text_chars = t.n
from (select upload_id, sum(char_length(content))::integer as n from public.upload_texts group by upload_id) t
where t.upload_id = u.id;

create function public.text_used(p_owner uuid, p_except uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(u.text_chars), 0)::bigint from public.uploads u
  where u.owner_id = p_owner and u.id is distinct from p_except;
$$;
revoke all on function public.text_used(uuid, uuid) from public, anon, authenticated;
grant execute on function public.text_used(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 2. Filas que solo se acumulan: tope por día (UTC) y total por cuenta. Se cuentan las escrituras, así que
--    crear y borrar en bucle también gasta. Solo cuenta lo que hace una persona con su sesión: el worker
--    y la copia de datos no tienen auth.uid().
-- ---------------------------------------------------------------------------
create table public.write_counts (
  owner_id uuid not null references auth.users (id) on delete cascade,
  what     text not null,
  day      date not null,
  today    integer not null,
  total    bigint not null,
  primary key (owner_id, what)
);
alter table public.write_counts enable row level security; -- sin políticas: nadie la lee ni la toca por la API
revoke all on public.write_counts from public, anon, authenticated;

create function public.count_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_max integer := tg_argv[0]::integer;
  v_day date := (now() at time zone 'utc')::date;
  v_row public.write_counts;
begin
  if v_owner is null then return null; end if;
  insert into public.write_counts as w (owner_id, what, day, today, total) values (v_owner, tg_table_name, v_day, 1, 1)
  on conflict (owner_id, what) do update
    set today = case when w.day = v_day then w.today + 1 else 1 end, day = v_day, total = w.total + 1
  returning * into v_row;
  if v_row.total > v_max::bigint * 100 then raise exception 'máximo de la cuenta' using errcode = 'EI432'; end if;
  if v_row.today > v_max then raise exception 'máximo del día' using errcode = 'EI433'; end if;
  return null;
end $$;
revoke all on function public.count_write() from public, anon, authenticated;

create trigger count_write after insert on public.reviews            for each row execute function public.count_write('3000');
create trigger count_write after insert on public.practice_answers   for each row execute function public.count_write('3000');
create trigger count_write after insert on public.technique_sessions for each row execute function public.count_write('500');
create trigger count_write after insert on public.mock_attempts      for each row execute function public.count_write('50');
create trigger count_write after insert on public.mock_exams         for each row execute function public.count_write('100');
create trigger count_write after insert on public.tutor_messages     for each row execute function public.count_write('600');
create trigger count_write after insert on public.exam_results       for each row execute function public.count_write('50');
create trigger count_write after insert on public.topics             for each row execute function public.count_write('1000');
create trigger count_write after insert on public.jobs               for each row execute function public.count_write('2500');
create trigger count_write after insert on public.llm_usage          for each row execute function public.count_write('2000');
create trigger count_write after insert on public.consents           for each row execute function public.count_write('50');
create trigger count_write after insert on public.support_grants     for each row execute function public.count_write('50');
create trigger count_write after insert on public.audit_log          for each row execute function public.count_write('300');

-- ---------------------------------------------------------------------------
-- 3. Campos que la persona puede escribir y no tenían tamaño máximo. "not valid": no se revisa lo ya guardado.
-- ---------------------------------------------------------------------------
alter table public.study_plans add constraint study_plans_methods_size check (pg_column_size(methods) <= 65536) not valid;
alter table public.mock_attempts add constraint mock_attempts_answers_size check (pg_column_size(answers) <= 524288) not valid;

-- ---------------------------------------------------------------------------
-- 4. login_failed se puede llamar sin sesión: solo admite huellas (sha256 en hexadecimal) y limpia lo vencido.
-- ---------------------------------------------------------------------------
create or replace function public.login_failed(p_pair text, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_pair is null or p_ip is null or char_length(p_pair) > 128 or char_length(p_ip) > 128 then
    raise exception 'datos inválidos' using errcode = 'EI422';
  end if;
  delete from public.login_attempts where at < now() - interval '15 minutes';
  insert into public.login_attempts (key_hash, scope) values (p_pair, 'pair'), (p_ip, 'ip');
end $$;
