-- Lectura de fotos y escaneos: cola automática, guardado por grupos y pedido con IA.
insert into auth.users (id, email, raw_user_meta_data) values
  ('99999999-9999-4999-8999-999999999991', 'ocr1@example.com', '{"display_name":"O","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}'),
  ('99999999-9999-4999-8999-999999999992', 'ocr2@example.com', '{"display_name":"P","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');
insert into public.courses (id, owner_id, name) values ('99999999-0000-4000-8000-000000000001', '99999999-9999-4999-8999-999999999991', 'Fotos');
insert into public.uploads (id, owner_id, course_id, file_name, object_key, bytes, kind, status, pages)
values ('99999999-0000-4000-8000-000000000002', '99999999-9999-4999-8999-999999999991', '99999999-0000-4000-8000-000000000001', 'f.pdf', 'ocr/f', 10, 'apuntes', 'procesando', 4);

-- test_queued_when_ready: al quedar listo con páginas por leer se encola una sola lectura, local.
update public.uploads set status = 'listo', ocr_pages = 3, ocr_todo = '{1,3,4}' where id = '99999999-0000-4000-8000-000000000002';
do $$ declare v public.jobs; begin
  select * into strict v from public.jobs where upload_id = '99999999-0000-4000-8000-000000000002' and kind = 'ocr';
  assert v.params ->> 'engine' = 'local' and v.status = 'pendiente' and v.owner_id = '99999999-9999-4999-8999-999999999991';
end $$;

-- test_save_group: texto, trozos, pendientes y avance van juntos; con otra posición no se guarda nada.
do $$ declare v_job uuid; v_ok boolean; v_up public.uploads; begin
  select id into v_job from public.claim_ingest_job() where upload_id = '99999999-0000-4000-8000-000000000002';
  assert v_job is not null, 'claim_ingest_job toma las lecturas';
  v_ok := public.save_ocr(v_job, 0, 3, '[{"page":1,"text":"Texto uno"}]', '[{"index":0,"pageStart":1,"pageEnd":1,"content":"Texto uno"}]', '{1}', 60);
  assert v_ok;
  assert not public.save_ocr(v_job, 0, 3, '[{"page":1,"text":"Otro"}]', '[]', '{1,3}', 60), 'otro proceso con la posición vieja no guarda';
  assert public.save_ocr(v_job, 3, 4, '[{"page":4,"text":"Cuatro"}]', '[{"index":0,"pageStart":4,"pageEnd":4,"content":"Cuatro"}]', '{4}', 100);
  select * into v_up from public.uploads where id = '99999999-0000-4000-8000-000000000002';
  assert v_up.ocr_todo = '{3}' and v_up.ocr_pages = 1 and v_up.text_chars = 15;
  assert (select content || source from public.upload_texts where upload_id = v_up.id and page = 1) = 'Texto unoocr';
  assert (select array_agg(chunk_index order by chunk_index) from public.chunks where upload_id = v_up.id) = '{0,1}';
  assert (select progress from public.jobs where id = v_job) = 99;
end $$;

-- test_enqueue_ia: solo el dueño, solo si queda algo y sin duplicar el que ya corre.
create function pg_temp.ask(p_user text) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user, true);
  perform public.enqueue_ocr('99999999-0000-4000-8000-000000000002');
  return 'ok';
exception when others then return sqlstate;
end $$;
do $$ begin
  assert pg_temp.ask('99999999-9999-4999-8999-999999999992') = 'EI404';
  assert pg_temp.ask('99999999-9999-4999-8999-999999999991') = 'EI423';
  update public.jobs set status = 'hecho' where upload_id = '99999999-0000-4000-8000-000000000002';
  assert pg_temp.ask('99999999-9999-4999-8999-999999999991') = 'ok';
  update public.jobs set status = 'hecho' where upload_id = '99999999-0000-4000-8000-000000000002';
  update public.uploads set ocr_todo = '{}' where id = '99999999-0000-4000-8000-000000000002';
  assert pg_temp.ask('99999999-9999-4999-8999-999999999991') = 'EI422';
end $$;

-- test_internal_only: guardar es del worker.
do $$ begin
  assert not has_function_privilege('authenticated', 'public.save_ocr(uuid, integer, integer, jsonb, jsonb, integer[], integer)', 'execute');
  assert not has_function_privilege('anon', 'public.enqueue_ocr(uuid)', 'execute');
end $$;
delete from auth.users where id in ('99999999-9999-4999-8999-999999999991', '99999999-9999-4999-8999-999999999992');
