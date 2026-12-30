-- Tests de 20261230100000_respaldos.sql. Se ejecutan con supabase/tests/run.sh.
\set ON_ERROR_STOP 1
insert into auth.users (id, email, raw_user_meta_data) values
  ('cccccccc-0000-0000-0000-000000000001', 'respaldo@example.test',
   '{"display_name":"R","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');
insert into public.courses (id, owner_id, name) values
  ('cccccccc-0000-0000-0000-0000000000c1', 'cccccccc-0000-0000-0000-000000000001', E'Anatomía\ncon "salto" y 𝑥');
insert into storage.objects (bucket_id, name) values ('material', 'r/uno'), ('material-staging', 'r/dos');

do $$ declare v uuid; v_lines bigint; t text; begin
  v := public.backup_snapshot();
  assert v is not null, 'debe crear la copia';

  -- test_snapshot_has_every_row
  select count(*) into v_lines from public.backup_parts p, regexp_split_to_table(p.body, E'\n') l where p.run_id = v;
  assert v_lines = (select row_count from public.backup_runs where id = v), 'una línea por fila';
  assert exists (select 1 from public.backup_parts p, regexp_split_to_table(p.body, E'\n') l
    where l::jsonb ->> 't' = 'public.courses' and l::jsonb -> 'r' ->> 'name' = E'Anatomía\ncon "salto" y 𝑥'), 'falta la materia';
  assert exists (select 1 from public.backup_parts p, regexp_split_to_table(p.body, E'\n') l
    where l::jsonb ->> 't' = 'auth.users' and l::jsonb -> 'r' ->> 'email' = 'respaldo@example.test'), 'falta la cuenta';

  -- test_snapshot_lists_only_final_files
  assert exists (select 1 from public.backup_parts p, regexp_split_to_table(p.body, E'\n') l
    where l::jsonb ->> 't' = 'storage.objects' and l::jsonb -> 'r' ->> 'name' = 'r/uno'), 'falta el archivo';
  assert not exists (select 1 from public.backup_parts where body like '%r/dos%'), 'lo que está por revisar no se respalda';

  -- test_one_at_a_time
  assert public.backup_snapshot() is null, 'no debe haber dos a la vez';
  update public.backup_runs set started_at = now() - interval '16 minutes' where id = v;
  assert public.backup_snapshot() is not null, 'una copia interrumpida no bloquea las siguientes';
  assert (select status = 'error' from public.backup_runs where id = v), 'la interrumpida queda como error';
  assert not exists (select 1 from public.backup_parts where run_id = v), 'los trozos viejos se borran';

  -- test_private
  foreach t in array array['anon', 'authenticated'] loop
    assert not has_table_privilege(t, 'public.backup_runs', 'select, insert, update, delete'), t || ' no lee backup_runs';
    assert not has_table_privilege(t, 'public.backup_parts', 'select, insert, update, delete'), t || ' no lee backup_parts';
    assert not has_function_privilege(t, 'public.backup_snapshot()', 'execute'), t || ' no copia la base';
  end loop;
  assert not has_function_privilege('anon', 'public.last_backup()', 'execute'), 'sin sesión no se consulta';
end $$;

delete from public.backup_runs;
delete from storage.objects where name in ('r/uno', 'r/dos');
delete from auth.users where email = 'respaldo@example.test';
