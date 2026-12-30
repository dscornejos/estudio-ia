-- Respaldos automáticos (design_docs/respaldos.md): copia coherente de la base para guardarla cifrada fuera de Supabase.
-- Reversión: supabase/rollbacks/20261230100000_respaldos.down.sql

-- Una fila por intento. Sin datos personales: solo fechas, cantidades y un código de error.
create table public.backup_runs (
  id            uuid primary key default gen_random_uuid(),
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  status        text not null default 'en_curso' check (status in ('en_curso', 'hecho', 'error')),
  row_count     bigint not null default 0,
  bytes         bigint not null default 0,
  files_total   integer not null default 0,
  files_pending integer not null default 0,
  error_code    text check (char_length(error_code) <= 60)
);
create index backup_runs_started on public.backup_runs (started_at desc);
alter table public.backup_runs enable row level security; -- sin políticas: solo la clave de servicio
revoke all on public.backup_runs from public, anon, authenticated;
grant select, update on public.backup_runs to service_role;

-- La copia mientras se descarga, en trozos de ~1 MB. Se borra al terminar.
create table public.backup_parts (
  run_id uuid not null references public.backup_runs (id) on delete cascade,
  n      integer not null,
  body   text not null,
  primary key (run_id, n)
);
alter table public.backup_parts enable row level security;
revoke all on public.backup_parts from public, anon, authenticated;
grant select, delete on public.backup_parts to service_role;

-- Copia todas las tablas de public (también las que se creen después), las cuentas y la lista de archivos.
-- Es una sola transacción: ninguna fila queda apuntando a otra que no esté. Devuelve null si ya hay una en curso.
-- Cada línea es {"t": tabla, "r": fila}. Fuera: lo temporal y los propios respaldos.
create function public.backup_snapshot() returns uuid
language plpgsql security definer
set search_path = '' set statement_timeout = '240s' set default_transaction_isolation = 'repeatable read' as $$
declare
  v_run uuid;
  v_n integer := 0;
  v_rows bigint := 0;
  v_got bigint;
  v_files integer;
  v_parts integer;
  v_source record;
begin
  perform pg_advisory_xact_lock(hashtext('backup_snapshot'));
  update public.backup_runs set status = 'error', finished_at = now(), error_code = 'interrumpido'
    where status = 'en_curso' and started_at < now() - interval '15 minutes';
  if exists (select 1 from public.backup_runs where status = 'en_curso') then return null; end if;
  delete from public.backup_parts where true; -- la API de Supabase rechaza un delete sin where
  delete from public.backup_runs where started_at < now() - interval '90 days';
  insert into public.backup_runs default values returning id into v_run;

  for v_source in
    select 'auth.users' as t,
      $q$select jsonb_build_object('id', j -> 'id', 'email', j -> 'email', 'encrypted_password', j -> 'encrypted_password',
           'raw_user_meta_data', j -> 'raw_user_meta_data', 'email_confirmed_at', j -> 'email_confirmed_at') as r
         from (select to_jsonb(u) as j from auth.users u) q$q$ as q
    union all
    select 'storage.objects',
      $q$select jsonb_build_object('bucket', j -> 'bucket_id', 'name', j -> 'name', 'mime', j -> 'metadata' -> 'mimetype',
           'size', j -> 'metadata' -> 'size', 'version', coalesce(j -> 'metadata' -> 'eTag', j -> 'updated_at')) as r
         from (select to_jsonb(o) as j from storage.objects o where o.bucket_id in ('material', 'laminas')) q$q$
    union all
    select 'public.' || c.relname,
      format('select to_jsonb(x) - %L::text[] as r from public.%I x',
        coalesce((select array_agg(a.attname::text) from pg_catalog.pg_attribute a where a.attrelid = c.oid and a.attgenerated <> ''), '{}'),
        c.relname)
    from pg_catalog.pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relispartition
      and c.relname not in ('backup_runs', 'backup_parts', 'login_attempts', 'job_llm_responses')
  loop
    execute format($q$
      with lines as (
        select jsonb_build_object('t', %L::text, 'r', s.r)::text as line, row_number() over () as i from (%s) s
      ), sized as (
        select line, i, sum(octet_length(line)) over (order by i) / 1000000 as part from lines
      ), parts as (
        insert into public.backup_parts (run_id, n, body)
        select $1, $2 + row_number() over (order by part), string_agg(line, E'\n' order by i) from sized group by part
        returning 1
      )
      select (select count(*) from lines), (select count(*) from parts)$q$, v_source.t, v_source.q)
      into v_got, v_parts using v_run, v_n;
    v_n := v_n + v_parts;
    v_rows := v_rows + v_got;
    if v_source.t = 'storage.objects' then v_files := v_got; end if;
  end loop;

  update public.backup_runs set row_count = v_rows, files_total = v_files, files_pending = v_files where id = v_run;
  return v_run;
end $$;
revoke all on function public.backup_snapshot() from public, anon, authenticated;
grant execute on function public.backup_snapshot() to service_role;

-- Para «Mi cuenta»: cuándo se guardó el último respaldo y si le faltan archivos. Nada más.
create function public.last_backup() returns table (at timestamptz, files_pending integer)
language sql stable security definer set search_path = '' as $$
  select r.finished_at, r.files_pending from public.backup_runs r
  where r.status = 'hecho' order by r.finished_at desc limit 1;
$$;
revoke all on function public.last_backup() from public, anon, authenticated;
grant execute on function public.last_backup() to authenticated, service_role;
