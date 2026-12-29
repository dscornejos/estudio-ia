-- Tests de las técnicas de estudio (20261229010000): registro de sesiones, fichas de tema y su cola.
-- Usa dos cuentas propias: Noa (aaaa…01) y Leo (aaaa…02).
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'noa@example.test',
   '{"display_name":"Noa","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'leo@example.test',
   '{"display_name":"Leo","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');

do $$
declare v_o uuid; v_c uuid; v_u uuid; v_t uuid; v_i uuid; p text;
begin
  foreach p in array array['n', 'l'] loop
    v_o := case p when 'n' then 'aaaaaaaa-0000-4000-8000-000000000001' else 'aaaaaaaa-0000-4000-8000-000000000002' end;
    insert into public.courses (owner_id, name) values (v_o, 'Curso ' || p) returning id into v_c;
    insert into public.uploads (owner_id, course_id, file_name, object_key, bytes, kind, status, pages)
    values (v_o, v_c, 'a.pdf', 'k-tec-' || p, 10, 'apuntes', 'listo', 1) returning id into v_u;
    insert into public.chunks (owner_id, course_id, upload_id, chunk_index, page_start, page_end, content)
    values (v_o, v_c, v_u, 0, 1, 1, 'El nódulo sinusal marca el ritmo del corazón.');
    insert into public.topics (owner_id, course_id, name) values (v_o, v_c, 'Uno') returning id into v_t;
    insert into public.study_items (owner_id, course_id, topic_id, type, origin, body, source_upload_id, source_page, source_quote)
    values (v_o, v_c, v_t, 'flashcard', 'inspirado', '{"front":"q","back":"a"}', v_u, 1, 'El nódulo sinusal marca el ritmo') returning id into v_i;
    perform set_config('x.' || p || 'c', v_c::text, false);
    perform set_config('x.' || p || 'u', v_u::text, false);
    perform set_config('x.' || p || 't', v_t::text, false);
    perform set_config('x.' || p || 'i', v_i::text, false);
  end loop;
  insert into public.topics (owner_id, course_id, name)
  values ('aaaaaaaa-0000-4000-8000-000000000001', current_setting('x.nc')::uuid, 'Dos') returning id into v_t;
  perform set_config('x.nt2', v_t::text, false);
  insert into public.courses (owner_id, name) values ('aaaaaaaa-0000-4000-8000-000000000001', 'Vacío') returning id into v_c;
  perform set_config('x.nvacio', v_c::text, false);
  insert into public.topics (owner_id, course_id, name) values ('aaaaaaaa-0000-4000-8000-000000000001', v_c, 'Suelto') returning id into v_t;
  perform set_config('x.nvt', v_t::text, false);
end $$;

-- Sin sesión: anon ni siquiera puede llamar a las funciones ni leer las tablas.
do $$ begin
  assert not has_function_privilege('anon', 'public.record_technique(uuid, text, uuid, numeric, integer, integer, jsonb)', 'execute'), 'anon registra sesiones';
  assert not has_function_privilege('anon', 'public.enqueue_sheet(uuid, uuid)', 'execute'), 'anon pide fichas';
  assert not has_function_privilege('authenticated', 'public.topic_sheets_upload_gone()', 'execute'), 'función interna expuesta';
  assert not has_table_privilege('anon', 'public.technique_sessions', 'select') and not has_table_privilege('anon', 'public.topic_sheets', 'select'), 'anon lee tablas';
  assert not has_table_privilege('authenticated', 'public.topic_sheets', 'insert, update'), 'el estudiante escribe fichas';
end $$;
set role authenticated;
do $$ begin
  perform set_config('request.jwt.claim.sub', '', false);
  begin
    perform public.record_technique(current_setting('x.nc')::uuid, 'audio', null, null, 1, 1);
    raise exception 'registró sin sesión';
  exception when sqlstate 'EI401' then null; end;
  begin
    perform public.enqueue_sheet(current_setting('x.nc')::uuid, current_setting('x.nt')::uuid);
    raise exception 'encoló sin sesión';
  exception when sqlstate 'EI401' then null; end;
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', false);
end $$;

-- record_technique: guarda lo propio, ignora ítems ajenos, repetidos raros y notas fuera de rango.
do $$
declare v_id uuid; r public.technique_sessions; v record;
begin
  v_id := public.record_technique(current_setting('x.nc')::uuid, 'recuerdo-libre', current_setting('x.nt')::uuid, 0.667, 3, 99999,
    jsonb_build_array(
      jsonb_build_object('item_id', current_setting('x.ni'), 'score', 0.5),
      jsonb_build_object('item_id', current_setting('x.li'), 'score', 1),
      jsonb_build_object('item_id', current_setting('x.ni'), 'score', 7),
      jsonb_build_object('item_id', current_setting('x.ni'), 'score', 'mucho'),
      jsonb_build_object('item_id', 'no-es-uuid', 'score', 1),
      '"texto"'::jsonb));
  select * into r from public.technique_sessions where id = v_id;
  assert r.score = 0.667 and r.items = 3 and r.duration_s = 14400, 'guardó mal la sesión';
  assert r.results = jsonb_build_array(jsonb_build_object('item_id', current_setting('x.ni'), 'score', 0.5)), 'no filtró los resultados: ' || r.results;
  v_id := public.record_technique(current_setting('x.nc')::uuid, 'audio', null, null, 0, 0);
  assert (select score is null and results = '[]' from public.technique_sessions where id = v_id), 'sesión sin nota';

  for v in select * from (values
      ('técnica', 'Audio!', 0.5, 1, 1, '[]'::jsonb), ('técnica nula', null, 0.5, 1, 1, '[]'), ('nota', 'audio', 1.2, 1, 1, '[]'),
      ('ítems', 'audio', 0.5, 501, 1, '[]'), ('ítems nulos', 'audio', 0.5, null, 1, '[]'), ('duración', 'audio', 0.5, 1, -1, '[]'),
      ('resultados', 'audio', 0.5, 1, 1, '{}'),
      ('demasiados', 'audio', 0.5, 1, 1, (select jsonb_agg('{}'::jsonb) from generate_series(1, 201)))) t(que, tec, nota, n, dur, res) loop
    begin
      perform public.record_technique(current_setting('x.nc')::uuid, v.tec, null, v.nota, v.n, v.dur, v.res);
      raise exception 'aceptó %', v.que;
    exception when sqlstate 'EI422' then null; end;
  end loop;

  begin
    perform public.record_technique(current_setting('x.lc')::uuid, 'audio', null, null, 1, 1);
    raise exception 'registró en un curso ajeno';
  exception when sqlstate 'EI404' then null; end;
  begin
    perform public.record_technique(current_setting('x.nc')::uuid, 'audio', current_setting('x.nvt')::uuid, null, 1, 1);
    raise exception 'aceptó un tema de otro curso';
  exception when sqlstate 'EI404' then null; end;
  begin
    insert into public.technique_sessions (owner_id, course_id, technique, items, duration_s)
    values (auth.uid(), current_setting('x.nc')::uuid, 'audio', 1, 1);
    raise exception 'escribió una sesión a mano';
  exception when insufficient_privilege then null; end;
  begin
    delete from public.technique_sessions;
    raise exception 'borró sesiones a mano';
  exception when insufficient_privilege then null; end;
end $$;

-- enqueue_sheet: idempotente por tema, una ficha a la vez, nada ajeno ni sin material.
do $$
declare v_a uuid; v_b uuid;
begin
  v_a := public.enqueue_sheet(current_setting('x.nc')::uuid, current_setting('x.nt')::uuid);
  v_b := public.enqueue_sheet(current_setting('x.nc')::uuid, current_setting('x.nt')::uuid);
  assert v_a = v_b, 'duplicó el trabajo';
  assert (select kind = 'sheet' and params = jsonb_build_object('focus_topic_id', current_setting('x.nt')) from public.jobs where id = v_a), 'trabajo mal formado';
  perform set_config('x.job', v_a::text, false);
  begin
    perform public.enqueue_sheet(current_setting('x.nc')::uuid, current_setting('x.nt2')::uuid);
    raise exception 'dos fichas a la vez';
  exception when sqlstate 'EI423' then null; end;
  begin
    perform public.enqueue_sheet(current_setting('x.lc')::uuid, current_setting('x.lt')::uuid);
    raise exception 'ficha de un curso ajeno';
  exception when sqlstate 'EI404' then null; end;
  begin
    perform public.enqueue_sheet(current_setting('x.nc')::uuid, null);
    raise exception 'ficha sin tema';
  exception when sqlstate 'EI404' then null; end;
  begin
    perform public.enqueue_sheet(current_setting('x.nvacio')::uuid, current_setting('x.nvt')::uuid);
    raise exception 'ficha sin material';
  exception when sqlstate 'EI409' then null; end;
end $$;

-- El worker toma el trabajo y guarda la ficha.
set role service_role;
do $$
declare v_job public.jobs; k integer;
begin
  -- Otros archivos de prueba pueden haber dejado trabajos en la cola: se toman hasta llegar al nuestro.
  for k in 1..50 loop
    select * into v_job from public.claim_job();
    exit when v_job.id is null or v_job.id = current_setting('x.job')::uuid;
  end loop;
  assert v_job.id = current_setting('x.job')::uuid and v_job.kind = 'sheet' and v_job.status = 'en_curso', 'claim_job no tomó la ficha';
  insert into public.topic_sheets (owner_id, course_id, topic_id, job_id, body, sources)
  values (v_job.owner_id, v_job.course_id, current_setting('x.nt')::uuid, v_job.id, '{"notes":[{"text":"a","source":0},{"text":"b","source":1}]}',
    jsonb_build_array(
      jsonb_build_object('upload_id', current_setting('x.nu'), 'page', 1, 'quote', 'El nódulo sinusal marca el ritmo'),
      jsonb_build_object('upload_id', gen_random_uuid(), 'page', 2, 'quote', 'otra cita de otro archivo')));
end $$;

-- Aislamiento: la otra cuenta no ve ni borra nada.
set role authenticated;
do $$
declare n integer;
begin
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000002', false);
  assert (select count(*) from public.topic_sheets) = 0 and (select count(*) from public.technique_sessions) = 0, 've lo ajeno';
  delete from public.topic_sheets;
  get diagnostics n = row_count;
  assert n = 0, 'borró una ficha ajena';
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', false);
  assert (select count(*) from public.topic_sheets) = 1 and (select count(*) from public.technique_sessions) = 2, 'no ve lo suyo';
end $$;

-- Borrar el archivo quita solo sus citas y conserva la ficha y el orden (REQ-016).
set role service_role;
delete from public.uploads where id = current_setting('x.nu')::uuid;
do $$
declare s public.topic_sheets;
begin
  select * into s from public.topic_sheets where course_id = current_setting('x.nc')::uuid;
  assert s.id is not null, 'se perdió la ficha';
  assert s.sources -> 0 = '{"deleted": true}' and s.sources -> 1 ->> 'page' = '2' and jsonb_array_length(s.sources) = 2, 'citas mal: ' || s.sources;
  assert s.sources::text not like '%sinusal%', 'quedó la cita del archivo borrado';
end $$;

-- El dueño puede borrar su ficha; borrar el tema conserva las sesiones.
set role authenticated;
do $$
declare n integer;
begin
  delete from public.topic_sheets;
  get diagnostics n = row_count;
  assert n = 1, 'no pudo borrar su ficha';
  delete from public.topics where id = current_setting('x.nt')::uuid;
  assert (select count(*) from public.technique_sessions where topic_id is null) = 2, 'borrar el tema se llevó las sesiones';
end $$;
reset role;
