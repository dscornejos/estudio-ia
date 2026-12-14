-- Tests de FU-03 (materias, archivos, texto, trozos, trabajos). Se ejecutan con supabase/tests/run.sh
-- después de cuentas.test.sql, que crea a Ana (1111…) y Ope, operador (3333…); Caro ya se borró allí,
-- así que aquí se crea Caro (4444…) como segunda estudiante.
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('44444444-4444-4444-4444-444444444444', 'caro@example.test',
   '{"display_name":"Caro","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');

set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false); end $$;
do $$ begin perform set_config('request.jwt.claims', '{"aal":"aal1"}', false); end $$;

insert into public.courses (name) values ('Anatomía');
select set_config('test.ca', id::text, false) from public.courses where name = 'Anatomía' \g /dev/null

-- test_upload_requires_kind (REQ-012) y test_rights_declaration_required (REQ-030)
do $$ begin
  begin
    perform public.create_upload(current_setting('test.ca')::uuid, 'x.pdf', 1000, null, false);
    raise exception 'debió exigir kind';
  exception when sqlstate 'EI422' then null;
  end;
  begin
    perform public.create_upload(current_setting('test.ca')::uuid, 'libro.pdf', 1000, 'libro', false);
    raise exception 'debió exigir la declaración de derechos';
  exception when sqlstate 'EI422' then null;
  end;
end $$;

-- test_upload_size_and_quota (REQ-011)
do $$
declare v_id uuid; v_before bigint := (select used_bytes from public.my_storage());
begin
  perform set_config('test.before', v_before::text, false);
  -- Partimos de una cuenta con lo que dejaron otros tests (unos pocos bytes); se ocupa el resto.
  begin
    perform public.create_upload(current_setting('test.ca')::uuid, 'grande.pdf', 104857601, 'apuntes', false);
    raise exception 'debió rechazar 50 MB + 1 byte';
  exception when sqlstate 'EI413' then null;
  end;
  -- 20 archivos de 50 MiB = 1 000 MiB < 1 GiB (1 024 MiB): caben.
  for i in 1..20 loop
    perform public.create_upload(current_setting('test.ca')::uuid, 'p' || i || '.pdf', 52428800, 'apuntes', false);
  end loop;
  begin
    perform public.create_upload(current_setting('test.ca')::uuid, 'p21.pdf', 52428800, 'apuntes', false);
    raise exception 'debió rechazar por cuota llena';
  exception when sqlstate 'EI429' then null;
  end;
  assert (select used_bytes from public.my_storage()) = v_before + 1048576000, 'uso de cuota incorrecto';
  -- Lo que queda libre (24 MiB menos lo previo) sí cabe.
  v_id := public.create_upload(current_setting('test.ca')::uuid, 'libro.pdf', 25165824 - v_before, 'libro', true);
  assert (select (rights_declaration ->> 'accepted')::boolean from public.uploads where id = v_id), 'falta la declaración';
  assert (select object_key from public.uploads where id = v_id) = '11111111-1111-1111-1111-111111111111/' || v_id,
    'clave de objeto inesperada';
end $$;

-- Una reserva vencida (sin archivo tras 2 h) deja de contar; un archivo en error tampoco.
reset role;
update public.uploads set created_at = now() - interval '3 hours'
  where owner_id = '11111111-1111-1111-1111-111111111111' and file_name in ('p1.pdf', 'p2.pdf');
update public.uploads set status = 'error' where file_name = 'p3.pdf';
set role authenticated;
do $$ begin
  assert (select used_bytes from public.my_storage()) = 1073741824 - 3 * 52428800,
    'las reservas vencidas o con error siguen contando';
end $$;

-- mark_uploaded encola un trabajo; repetirlo es 409.
do $$
declare v_up uuid; v_job uuid;
begin
  select id into v_up from public.uploads where file_name = 'p4.pdf';
  v_job := public.mark_uploaded(v_up);
  assert (select status from public.uploads where id = v_up) = 'recibido', 'no pasó a recibido';
  assert (select kind from public.jobs where id = v_job) = 'ingest', 'no encoló la ingesta';
  begin
    perform public.mark_uploaded(v_up);
    raise exception 'debió rechazar la segunda marca';
  exception when sqlstate 'EI409' then null;
  end;
end $$;

-- test_expired_reservation: una reserva vencida (ya fuera de cuota) no se puede completar.
do $$ begin
  begin
    perform public.mark_uploaded((select id from public.uploads where file_name = 'p1.pdf'));
    raise exception 'completó una reserva vencida';
  exception when sqlstate 'EI410' then null;
  end;
end $$;

-- test_chunk_topic_other_owner: no se etiqueta un trozo con un tema ajeno (se prueba más abajo con Caro).

-- El estudiante no puede cambiar estado ni escribir texto, trozos o trabajos.
do $$ begin
  begin
    update public.uploads set status = 'listo' where file_name = 'p4.pdf';
    raise exception 'pudo cambiar el estado';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.chunks (owner_id, course_id, upload_id, chunk_index, page_start, page_end, content)
    select owner_id, course_id, id, 0, 1, 1, 'x' from public.uploads where file_name = 'p4.pdf';
    raise exception 'pudo escribir trozos';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.upload_texts (upload_id, page, owner_id, content)
    select id, 1, owner_id, 'x' from public.uploads where file_name = 'p4.pdf';
    raise exception 'pudo escribir texto';
  exception when insufficient_privilege then null;
  end;
end $$;

-- El worker (clave de servicio) toma el trabajo, guarda texto y trozos y lo marca listo.
reset role;
set role service_role;
do $$
declare j public.jobs; v_up uuid;
begin
  select * into j from public.claim_job();
  assert j.id is not null and j.status = 'en_curso' and j.attempts = 1, 'claim_job no tomó el trabajo';
  assert (select count(*) from public.claim_job()) = 0, 'el mismo trabajo se tomó dos veces';
  v_up := j.upload_id;
  insert into public.upload_texts (upload_id, page, owner_id, content) values
    (v_up, 1, j.owner_id, 'El corazón tiene cuatro cavidades.'),
    (v_up, 2, j.owner_id, 'Los pulmones realizan el intercambio gaseoso.');
  insert into public.chunks (owner_id, course_id, upload_id, chunk_index, page_start, page_end, content)
  select j.owner_id, course_id, v_up, 0, 1, 2,
         'El corazón tiene cuatro cavidades. Los pulmones realizan el intercambio gaseoso.'
  from public.uploads where id = v_up;
  update public.uploads set status = 'listo', pages = 2, mime = 'application/pdf', processed_at = now() where id = v_up;
  update public.jobs set status = 'hecho', progress = 100 where id = j.id;
end $$;
reset role;

-- test_search_chunks (FTS en español: plurales y tildes normalizados)
set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false); end $$;
do $$ begin
  assert (select count(*) from public.search_chunks(current_setting('test.ca')::uuid, 'cavidades del corazón')) = 1,
    'la búsqueda no encontró el trozo';
  assert (select page_end from public.search_chunks(current_setting('test.ca')::uuid, 'pulmon')) = 2,
    'la búsqueda no devuelve las páginas';
  -- El trozo agrupa las páginas 1-2, pero "pulmones" solo está en la 2 y "corazón" en la 1.
  assert (select match_page from public.search_chunks(current_setting('test.ca')::uuid, 'pulmones')) = 2,
    'la búsqueda no apunta a la página exacta';
  assert (select match_page from public.search_chunks(current_setting('test.ca')::uuid, 'corazón')) = 1,
    'la búsqueda no apunta a la primera página que coincide';
  assert (select snippet from public.search_chunks(current_setting('test.ca')::uuid, 'pulmones')) like '%' || U&'\E000' || 'pulmones' || U&'\E001' || '%',
    'el fragmento no resalta el término';
  assert (select count(*) from public.search_chunks(current_setting('test.ca')::uuid, 'riñón')) = 0,
    'la búsqueda devolvió algo que no está';
end $$;

reset role;
select set_config('test.ana_upload', id::text, false) from public.uploads where file_name = 'p5.pdf' \g /dev/null
set role authenticated;
-- test_rls_other_owner_404 (REQ-006): Caro no ve nada de Ana ni puede subir a su materia.
do $$ begin perform set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false); end $$;
do $$ begin
  assert (select count(*) from public.courses) = 0, 'Caro ve materias ajenas';
  assert (select count(*) from public.uploads) = 0, 'Caro ve archivos ajenos';
  assert (select count(*) from public.upload_texts) = 0, 'Caro ve texto ajeno';
  assert (select count(*) from public.chunks) = 0, 'Caro ve trozos ajenos';
  assert (select count(*) from public.jobs) = 0, 'Caro ve trabajos ajenos';
  assert (select count(*) from public.search_chunks(current_setting('test.ca')::uuid, 'corazón')) = 0,
    'Caro encuentra material ajeno';
  begin
    perform public.create_upload(current_setting('test.ca')::uuid, 'x.pdf', 10, 'apuntes', false);
    raise exception 'Caro subió a una materia ajena';
  exception when sqlstate 'EI404' then null;
  end;
  begin
    perform public.mark_uploaded((select id from public.uploads limit 1));
    raise exception 'debió dar 404';
  exception when sqlstate 'EI404' then null;
  end;
  begin
    insert into public.support_grants (upload_id, reason) values (current_setting('test.ana_upload')::uuid, 'ajeno');
    raise exception 'Caro concedió acceso a un archivo ajeno';
  exception when insufficient_privilege then null;
  end;
  update public.courses set name = 'robada' where id = current_setting('test.ca')::uuid;
  begin
    insert into public.courses (owner_id, name) values ('11111111-1111-1111-1111-111111111111', 'falsa');
    raise exception 'Caro creó una materia a nombre de Ana';
  exception when insufficient_privilege or check_violation then null;
  end;
end $$;

-- test_no_cross_account_dedup (REQ-015): el mismo hash en dos cuentas es válido; en la misma, no.
insert into public.courses (name) values ('Cálculo');
select set_config('test.cb', id::text, false) from public.courses where name = 'Cálculo' \g /dev/null
reset role;
do $$
declare v_b uuid; v_a uuid; v_a2 uuid;
begin
  perform set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
  v_b := public.create_upload(current_setting('test.cb')::uuid, 'mismo.pdf', 100, 'apuntes', false);
  update public.uploads set sha256 = repeat('a', 64) where id = v_b;
  select id into v_a from public.uploads where file_name = 'p4.pdf';
  update public.uploads set sha256 = repeat('a', 64) where id = v_a;
  select id into v_a2 from public.uploads where file_name = 'p5.pdf';
  begin
    update public.uploads set sha256 = repeat('a', 64) where id = v_a2;
    raise exception 'permitió duplicado en la misma cuenta';
  exception when unique_violation then null;
  end;
end $$;

-- test_operator_denied_by_default (REQ-007): el operador, incluso con segundo factor, no ve material.
set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false); end $$;
do $$ begin perform set_config('request.jwt.claims', '{"aal":"aal2"}', false); end $$;
do $$ begin
  assert public.is_operator(), 'el operador de prueba no está activo';
  assert (select count(*) from public.uploads) = 0, 'el operador ve archivos';
  assert (select count(*) from public.upload_texts) = 0, 'el operador ve texto';
  assert (select count(*) from public.chunks) = 0, 'el operador ve trozos';
end $$;
reset role;

-- test_delete_upload_cascades (REQ-016): borrar el archivo borra texto, trozos, trabajos y concesiones.
set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false); end $$;
do $$ begin perform set_config('request.jwt.claims', '{"aal":"aal1"}', false); end $$;
do $$
declare v_up uuid;
begin
  select id into v_up from public.uploads where file_name = 'p4.pdf';
  insert into public.support_grants (upload_id, reason) values (v_up, 'no se procesa');
  -- El estudiante no borra filas directamente (dejaría el original en el almacenamiento).
  begin
    delete from public.uploads where id = v_up;
    raise exception 'pudo borrar sin pasar por la API';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.courses where id = current_setting('test.ca')::uuid;
    raise exception 'pudo borrar la materia sin pasar por la API';
  exception when insufficient_privilege then null;
  end;
  perform set_config('test.del_upload', v_up::text, false);
end $$;
reset role;
set role service_role;  -- la API borra con la clave de servicio tras comprobar el dueño
delete from public.uploads where id = current_setting('test.del_upload')::uuid;
reset role;
set role authenticated;
do $$
declare v_up uuid := current_setting('test.del_upload')::uuid;
begin
  assert (select count(*) from public.upload_texts where upload_id = v_up) = 0, 'quedó texto';
  assert (select count(*) from public.chunks where upload_id = v_up) = 0, 'quedaron trozos';
  assert (select count(*) from public.jobs where upload_id = v_up) = 0, 'quedaron trabajos';
  assert (select count(*) from public.support_grants where upload_id = v_up) = 0, 'quedó la concesión';
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.chunks) = 0 and (select count(*) from public.upload_texts) = 0, 'el borrado no fue en cascada';
  assert (select public from storage.buckets where id = 'material') = false, 'el bucket es público';
  assert (select file_size_limit from storage.buckets where id = 'material-staging') = 52428800, 'límite del bucket';
end $$;

-- Etiquetar trozos solo con temas propios y de la misma materia.
set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false); end $$;
insert into public.topics (course_id, name) select current_setting('test.cb')::uuid, 'Límites';
reset role;
set role service_role;
insert into public.chunks (owner_id, course_id, upload_id, chunk_index, page_start, page_end, content)
select owner_id, course_id, id, 0, 1, 1, 'Trozo de Ana' from public.uploads where file_name = 'p5.pdf';
reset role;
set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false); end $$;
do $$ begin
  begin
    update public.chunks set topic_id = (select id from public.topics limit 1);  -- Ana no ve temas ajenos: null
    update public.chunks set topic_id = '00000000-0000-0000-0000-000000000000';
    raise exception 'etiquetó con un tema inexistente o ajeno';
  exception when insufficient_privilege or foreign_key_violation or check_violation then null;
  end;
end $$;
reset role;
do $$ declare v_topic uuid := (select id from public.topics where name = 'Límites'); begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
  begin
    update public.chunks set topic_id = v_topic;
    raise exception 'Ana etiquetó con un tema de Caro';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
