-- Permisos de la API, archivos que se quedaban colgados, límites y limpieza (20261228211500_seguridad.sql).
-- Se ejecuta con supabase/tests/run.sh. Crea sus propias cuentas (Eva 6666…, Fede 7777…).
\set ON_ERROR_STOP 1
reset role;

-- test_anon_functions: sin sesión solo se puede usar el límite de intentos de entrada. Si este test falla
-- por una función nueva, le falta `revoke all on function ... from public, anon, authenticated`.
do $$ declare v text; begin
  select string_agg(p.oid::regprocedure::text, ', ') into v
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
    and p.proname not in ('login_retry_after', 'login_failed')
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e');  -- extensiones
  assert v is null, 'anon puede ejecutar: ' || v;
end $$;

-- test_internal_functions: lo del worker tampoco está al alcance de una sesión.
do $$ declare f text; begin
  foreach f in array array['public.claim_job()', 'public.storage_used(uuid)', 'public.quota_bytes(uuid)',
                           'public.orphan_objects(text, integer)', 'public.handle_new_user()'] loop
    assert not has_function_privilege('authenticated', f, 'execute'), 'authenticated puede ejecutar ' || f;
  end loop;
  assert has_function_privilege('service_role', 'public.claim_job()', 'execute'), 'el worker perdió claim_job';
end $$;

-- test_rls_everywhere: toda tabla de public tiene RLS y anon no tiene ningún permiso sobre tablas ni vistas.
do $$ declare v text; begin
  select string_agg(c.relname, ', ') into v from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and not c.relrowsecurity;
  assert v is null, 'tablas sin RLS: ' || v;
  select string_agg(distinct c.relname, ', ') into v
  from pg_class c cross join unnest(array['select', 'insert', 'update', 'delete', 'truncate']) p
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm') and has_table_privilege('anon', c.oid, p);
  assert v is null, 'anon tiene permisos sobre: ' || v;
end $$;

-- test_no_cross_account_rows: con datos de dos cuentas, cada tabla con owner_id muestra solo lo propio. Se
-- recorre el catálogo para que una tabla nueva quede cubierta sin tocar este test.
insert into auth.users (id, email, raw_user_meta_data) values
  ('66666666-6666-6666-6666-666666666666', 'eva@example.test',
   '{"display_name":"Eva","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}'),
  ('77777777-7777-7777-7777-777777777777', 'fede@example.test',
   '{"display_name":"Fede","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');
insert into public.courses (id, owner_id, name) values
  ('66666666-0000-4000-8000-000000000001', '66666666-6666-6666-6666-666666666666', 'Química'),
  ('77777777-0000-4000-8000-000000000001', '77777777-7777-7777-7777-777777777777', 'Historia');
insert into public.uploads (id, owner_id, course_id, file_name, object_key, bytes, kind, status, sha256) values
  ('66666666-0000-4000-8000-000000000002', '66666666-6666-6666-6666-666666666666',
   '66666666-0000-4000-8000-000000000001', 'q.pdf', 'eva/q', 10, 'apuntes', 'listo', repeat('a', 64));
insert into public.upload_texts (upload_id, page, owner_id, content) values
  ('66666666-0000-4000-8000-000000000002', 1, '66666666-6666-6666-6666-666666666666', 'el enlace covalente');
insert into public.chunks (owner_id, course_id, upload_id, chunk_index, page_start, page_end, content) values
  ('66666666-6666-6666-6666-666666666666', '66666666-0000-4000-8000-000000000001',
   '66666666-0000-4000-8000-000000000002', 0, 1, 1, 'el enlace covalente');
insert into public.study_items (id, owner_id, course_id, type, origin, body, source_upload_id, source_page, source_quote)
values ('66666666-0000-4000-8000-000000000003', '66666666-6666-6666-6666-666666666666',
        '66666666-0000-4000-8000-000000000001', 'flashcard', 'inspirado', '{"front":"a","back":"b"}',
        '66666666-0000-4000-8000-000000000002', 1, 'el enlace covalente');

set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '77777777-7777-7777-7777-777777777777', false); end $$;
do $$ declare t record; v bigint; begin
  for t in select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'owner_id'
           where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v')
             and has_table_privilege('authenticated', c.oid, 'select') loop
    execute format('select count(*) from public.%I where owner_id is distinct from auth.uid()', t.relname) into v;
    assert v = 0, 'se ven filas ajenas en ' || t.relname;
  end loop;
  assert (select count(*) from public.courses) = 1, 'Fede debería ver solo su materia';
  assert not exists (select 1 from public.search_chunks('66666666-0000-4000-8000-000000000001', 'covalente', 5)),
    'la búsqueda devuelve material ajeno';
end $$;

reset role;

-- test_abandoned_ingest: un trabajo de ingesta abandonado libera su archivo.
insert into public.uploads (id, owner_id, course_id, file_name, object_key, bytes, kind, status) values
  ('66666666-0000-4000-8000-000000000004', '66666666-6666-6666-6666-666666666666',
   '66666666-0000-4000-8000-000000000001', 'colgado.pdf', 'eva/colgado', 10, 'apuntes', 'procesando');
insert into public.jobs (owner_id, kind, upload_id, status, attempts, locked_at) values
  ('66666666-6666-6666-6666-666666666666', 'ingest', '66666666-0000-4000-8000-000000000004', 'en_curso', 5, now() - interval '1 day');
set role service_role;
do $$ begin perform public.claim_job(); end $$;
do $$ begin
  assert (select status || '/' || error_code from public.uploads where id = '66666666-0000-4000-8000-000000000004')
    = 'error/abandonado', 'el archivo sigue colgado';
end $$;

-- test_reupload_after_error: el mismo archivo puede volver a subirse si el intento anterior falló; si no, no.
update public.uploads set sha256 = repeat('b', 64) where id = '66666666-0000-4000-8000-000000000004';
insert into public.uploads (owner_id, course_id, file_name, object_key, bytes, kind, status, sha256) values
  ('66666666-6666-6666-6666-666666666666', '66666666-0000-4000-8000-000000000001', 'otra.pdf', 'eva/otra', 10,
   'apuntes', 'procesando', repeat('b', 64));
do $$ begin
  insert into public.uploads (owner_id, course_id, file_name, object_key, bytes, kind, status, sha256) values
    ('66666666-6666-6666-6666-666666666666', '66666666-0000-4000-8000-000000000001', 'dup.pdf', 'eva/dup', 10,
     'apuntes', 'procesando', repeat('b', 64));
  raise exception 'debió rechazar el duplicado';
exception when unique_violation then null;
end $$;
reset role;

-- test_orphan_objects: solo objetos viejos que ninguna fila usa.
insert into storage.objects (bucket_id, name, created_at) values
  ('material', 'eva/q', now() - interval '9 days'),
  ('material', 'cuenta-borrada/x', now() - interval '9 days'),
  ('material', 'reciente/x', now()),
  ('material-staging', 'eva/q', now() - interval '5 hours'),
  ('material-staging', 'eva/otra', now() - interval '5 hours');
set role service_role;
do $$ begin
  assert (select array_agg(o) from public.orphan_objects('material') o) = array['cuenta-borrada/x'], 'huérfanos de material';
  assert (select array_agg(o) from public.orphan_objects('material-staging') o) = array['eva/q'], 'huérfanos de staging';
end $$;
reset role;

-- test_limits: 50 archivos en proceso y 200 materias por cuenta.
set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '77777777-7777-7777-7777-777777777777', false); end $$;
do $$ begin
  for i in 1..50 loop
    perform public.create_upload('77777777-0000-4000-8000-000000000001', 'a' || i || '.pdf', 10, 'apuntes', false);
  end loop;
  begin
    perform public.create_upload('77777777-0000-4000-8000-000000000001', 'a51.pdf', 10, 'apuntes', false);
    raise exception 'debió rechazar el archivo 51';
  exception when sqlstate 'EI431' then null;
  end;
  insert into public.courses (name) select 'M' || i from generate_series(1, 199) i;
  begin
    insert into public.courses (name) values ('una más');
    raise exception 'debió rechazar la materia 201';
  exception when sqlstate 'EI432' then null;
  end;
end $$;
reset role;
delete from storage.objects;
delete from auth.users where id in ('66666666-6666-6666-6666-666666666666', '77777777-7777-7777-7777-777777777777');
