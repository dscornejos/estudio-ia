-- Topes de datos por cuenta (20261229180000_topes.sql). Cuenta propia: Gema 88888888…
\set ON_ERROR_STOP 1
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('88888888-8888-4888-8888-888888888888', 'gema@example.test',
   '{"display_name":"Gema","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');
insert into public.courses (id, owner_id, name) values
  ('88888888-0000-4000-8000-000000000001', '88888888-8888-4888-8888-888888888888', 'Física');
insert into public.study_items (id, owner_id, course_id, type, origin, body) values
  ('88888888-0000-4000-8000-000000000003', '88888888-8888-4888-8888-888888888888',
   '88888888-0000-4000-8000-000000000001', 'flashcard', 'propio', '{"front":"a","back":"b"}');
insert into public.uploads (id, owner_id, course_id, file_name, object_key, bytes, kind, status, text_chars) values
  ('88888888-0000-4000-8000-000000000004', '88888888-8888-4888-8888-888888888888', '88888888-0000-4000-8000-000000000001', 'a.pdf', 'gema/a', 10, 'apuntes', 'listo', 700),
  ('88888888-0000-4000-8000-000000000005', '88888888-8888-4888-8888-888888888888', '88888888-0000-4000-8000-000000000001', 'b.pdf', 'gema/b', 10, 'apuntes', 'listo', 300);

-- test_text_used: suma la cuenta sin el archivo que se está procesando.
do $$ begin
  assert public.text_used('88888888-8888-4888-8888-888888888888', null) = 1000;
  assert public.text_used('88888888-8888-4888-8888-888888888888', '88888888-0000-4000-8000-000000000005') = 700;
  assert not has_function_privilege('authenticated', 'public.text_used(uuid, uuid)', 'execute');
  assert not has_table_privilege('authenticated', 'public.write_counts', 'select, insert, update, delete');
end $$;

-- test_service_not_counted: lo que escribe el worker no gasta el tope de la persona.
do $$ begin perform set_config('request.jwt.claim.sub', '', false); end $$;
insert into public.topics (owner_id, course_id, name, position) values
  ('88888888-8888-4888-8888-888888888888', '88888888-0000-4000-8000-000000000001', 'Ondas', 0);
do $$ begin
  assert not exists (select 1 from public.write_counts where owner_id = '88888888-8888-4888-8888-888888888888'), 'contó al worker';
end $$;

-- test_daily_cap: cuenta cada repaso, corta al pasar el tope y al día siguiente vuelve a dejar.
set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '88888888-8888-4888-8888-888888888888', false); end $$;
select count(*) from public.record_review('88888888-0000-4000-8000-000000000003', 3);
reset role;
do $$ begin
  assert (select today = 1 and total = 1 from public.write_counts where owner_id = '88888888-8888-4888-8888-888888888888' and what = 'reviews');
end $$;
update public.write_counts set today = 3000 where owner_id = '88888888-8888-4888-8888-888888888888' and what = 'reviews';
set role authenticated;
do $$ begin
  perform public.record_review('88888888-0000-4000-8000-000000000003', 3);
  assert false, 'debía cortar por el tope del día';
exception when sqlstate 'EI433' then null; end $$;
do $$ begin
  assert (select count(*) from public.reviews) = 1, 'el repaso rechazado no se guarda';
end $$;
-- El lote del repaso sin conexión se rechaza entero: el dispositivo lo conserva y lo reenvía otro día.
do $$ begin
  perform public.record_reviews('[{"id":"88888888-0000-4000-8000-0000000000aa","card_id":"88888888-0000-4000-8000-000000000003","grade":3,"age_s":5}]');
  assert false, 'debía cortar el lote';
exception when sqlstate 'EI433' then null; end $$;
reset role;
update public.write_counts set day = day - 1 where owner_id = '88888888-8888-4888-8888-888888888888' and what = 'reviews';
set role authenticated;
select count(*) from public.record_review('88888888-0000-4000-8000-000000000003', 3);
reset role;
do $$ begin
  assert (select today = 1 and total = 2 from public.write_counts where owner_id = '88888888-8888-4888-8888-888888888888' and what = 'reviews');
end $$;

-- test_total_cap: también hay un máximo de por vida.
update public.write_counts set total = 300000 where owner_id = '88888888-8888-4888-8888-888888888888' and what = 'reviews';
set role authenticated;
do $$ begin
  perform public.record_review('88888888-0000-4000-8000-000000000003', 3);
  assert false, 'debía cortar por el total';
exception when sqlstate 'EI432' then null; end $$;

-- test_topics_loop: crear y borrar temas en bucle también gasta.
do $$ declare v uuid; begin
  for i in 1..1000 loop
    insert into public.topics (course_id, name, position) values ('88888888-0000-4000-8000-000000000001', 'T' || i, i);
  end loop;
  begin
    insert into public.topics (course_id, name, position) values ('88888888-0000-4000-8000-000000000001', 'uno más', 1);
    assert false, 'debía cortar los temas';
  exception when sqlstate 'EI433' then null; end;
end $$;
reset role;

-- test_unbounded_fields: el método del plan y las respuestas de un simulacro tienen tamaño máximo.
insert into public.mock_exams (id, owner_id, course_id, title, blueprint, time_limit_min) values
  ('88888888-0000-4000-8000-000000000006', '88888888-8888-4888-8888-888888888888', '88888888-0000-4000-8000-000000000001', 'S', '{}', 10);
insert into public.mock_attempts (id, owner_id, mock_exam_id) values
  ('88888888-0000-4000-8000-000000000007', '88888888-8888-4888-8888-888888888888', '88888888-0000-4000-8000-000000000006');
set role authenticated;
do $$ begin
  perform public.submit_attempt('88888888-0000-4000-8000-000000000007', jsonb_build_object('x', repeat('a', 600000)));
  assert false, 'debía rechazar las respuestas enormes';
exception when check_violation then null; end $$;

-- test_login_failed: sin sesión no se pueden guardar textos largos.
reset role;
set role anon;
do $$ begin
  perform public.login_failed(repeat('a', 5000), 'b');
  assert false, 'debía rechazar la huella larga';
exception when sqlstate 'EI422' then null; end $$;
select public.login_failed(repeat('c', 64), repeat('d', 64));
reset role;
delete from auth.users where id = '88888888-8888-4888-8888-888888888888';
do $$ begin assert not exists (select 1 from public.write_counts where owner_id = '88888888-8888-4888-8888-888888888888'); end $$;
