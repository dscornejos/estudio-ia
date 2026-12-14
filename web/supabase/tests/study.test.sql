-- Tests de FU-06 (plan, ítems, repasos, simulacros, trabajos de generación). Corre después de
-- material.test.sql. Crea a Dani (5555…) con su propia materia y material, y usa a Caro (4444…)
-- como otra cuenta.
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('55555555-5555-5555-5555-555555555555', 'dani@example.test',
   '{"display_name":"Dani","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');

set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false); end $$;
do $$ begin perform set_config('request.jwt.claims', '{"aal":"aal1"}', false); end $$;
insert into public.courses (name) values ('Fisiología');
select set_config('test.cd', id::text, false) from public.courses where name = 'Fisiología' \g /dev/null

-- test_enqueue_requires_material: sin trozos no hay nada que generar (409).
do $$ begin
  begin
    perform public.enqueue_generation(current_setting('test.cd')::uuid, 'flashcards', '{"count": 5}');
    raise exception 'debió exigir material';
  exception when sqlstate 'EI409' then null;
  end;
end $$;

-- Material listo (lo que haría el worker de ingesta).
reset role;
do $$
declare v_up uuid; v_owner uuid := '55555555-5555-5555-5555-555555555555';
begin
  insert into public.uploads (owner_id, course_id, file_name, object_key, bytes, kind, status, pages)
  values (v_owner, current_setting('test.cd')::uuid, 'fisio.pdf', 'k', 1000, 'apuntes', 'listo', 2)
  returning id into v_up;
  perform set_config('test.up', v_up::text, false);
  insert into public.upload_texts (upload_id, page, owner_id, content) values
    (v_up, 1, v_owner, 'El corazón bombea sangre a todo el cuerpo.'),
    (v_up, 2, v_owner, 'Los riñones filtran la sangre y producen orina.');
  insert into public.chunks (owner_id, course_id, upload_id, chunk_index, page_start, page_end, content)
  values (v_owner, current_setting('test.cd')::uuid, v_up, 0, 1, 2,
          'El corazón bombea sangre a todo el cuerpo. Los riñones filtran la sangre y producen orina.');
  perform set_config('test.ch', (select id::text from public.chunks where upload_id = v_up), false);
end $$;

-- test_enqueue_generation: validación, idempotencia y aislamiento.
set role authenticated;
do $$
declare v_a uuid; v_b uuid; v_plan uuid;
begin
  begin
    perform public.enqueue_generation(current_setting('test.cd')::uuid, 'flashcards', '{"count": 51}');
    raise exception 'debió rechazar más de 50 flashcards';
  exception when sqlstate 'EI422' then null;
  end;
  begin
    perform public.enqueue_generation(current_setting('test.cd')::uuid, 'mock', '{"time_limit_min": 1}');
    raise exception 'debió rechazar 1 minuto';
  exception when sqlstate 'EI422' then null;
  end;
  begin
    perform public.enqueue_generation(current_setting('test.cd')::uuid, 'resumen', '{}');
    raise exception 'debió rechazar un tipo desconocido';
  exception when sqlstate 'EI422' then null;
  end;
  begin
    perform public.enqueue_generation(current_setting('test.cd')::uuid, 'flashcards', '{"count": "muchas"}');
    raise exception 'debió rechazar una cantidad no numérica';
  exception when sqlstate 'EI422' then null;
  end;
  v_a := public.enqueue_generation(current_setting('test.cd')::uuid, 'flashcards', '{"count": 5, "extra": "x"}');
  v_b := public.enqueue_generation(current_setting('test.cd')::uuid, 'flashcards', '{"count": 7}');
  assert v_a = v_b, 'dos trabajos iguales en curso';
  assert (select params from public.jobs where id = v_a) = '{"count": 5}'::jsonb, 'guardó parámetros desconocidos';
  v_plan := public.enqueue_generation(current_setting('test.cd')::uuid, 'plan', '{"count": 3}');
  assert (select params from public.jobs where id = v_plan) = '{}'::jsonb, 'el plan no lleva parámetros';
  assert (select course_id from public.jobs where id = v_plan) = current_setting('test.cd')::uuid, 'sin curso';
  perform set_config('test.job', v_a::text, false);
end $$;

-- Otra cuenta no puede encolar sobre la materia de Dani (404, como si no existiera).
do $$ begin perform set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false); end $$;
do $$ begin
  begin
    perform public.enqueue_generation(current_setting('test.cd')::uuid, 'plan', '{}');
    raise exception 'Caro encoló sobre la materia de Dani';
  exception when sqlstate 'EI404' then null;
  end;
end $$;
reset role;

-- El worker guarda un plan, dos flashcards, una pregunta y un simulacro.
do $$
declare
  v_owner uuid := '55555555-5555-5555-5555-555555555555';
  v_course uuid := current_setting('test.cd')::uuid;
  v_chunk uuid := current_setting('test.ch')::uuid;
  v_up uuid := current_setting('test.up')::uuid;
  v_card uuid; v_mcq uuid; v_open uuid; v_mock uuid;
begin
  insert into public.study_plans (owner_id, course_id, subject, domain, methodology_id, rationale, confidence)
  values (v_owner, v_course, 'Fisiología', 'medicina_salud', 'recuerdo-activo-casos', 'Mucho contenido factual.', 0.9);
  insert into public.study_items (owner_id, course_id, type, origin, body, source_chunk_id, source_upload_id, source_page, source_quote)
  values (v_owner, v_course, 'flashcard', 'inspirado', '{"front":"¿Qué bombea el corazón?","back":"Sangre"}',
          v_chunk, v_up, 1, 'El corazón bombea sangre a todo el cuerpo')
  returning id into v_card;
  insert into public.study_items (owner_id, course_id, type, origin, body, source_chunk_id, source_upload_id, source_page, source_quote)
  values (v_owner, v_course, 'mcq', 'inspirado',
          '{"front":"¿Qué órgano filtra la sangre?","back":"Riñón","options":["Riñón","Hígado","Bazo","Pulmón"]}',
          v_chunk, v_up, 2, 'Los riñones filtran la sangre y producen orina')
  returning id into v_mcq;
  insert into public.study_items (owner_id, course_id, type, origin, body, source_chunk_id, source_upload_id, source_page, source_quote)
  values (v_owner, v_course, 'open', 'inspirado', '{"front":"Explica la función renal","back":"Filtrar la sangre"}',
          v_chunk, v_up, 2, 'Los riñones filtran la sangre y producen orina')
  returning id into v_open;
  insert into public.mock_exams (owner_id, course_id, title, time_limit_min) values (v_owner, v_course, 'Simulacro 1', 30)
  returning id into v_mock;
  insert into public.mock_questions (mock_exam_id, position, owner_id, study_item_id) values
    (v_mock, 1, v_owner, v_mcq), (v_mock, 2, v_owner, v_open);
  perform set_config('test.card', v_card::text, false);
  perform set_config('test.mcq', v_mcq::text, false);
  perform set_config('test.mock', v_mock::text, false);

  -- test_item_requires_source: sin cita no se guarda.
  begin
    insert into public.study_items (owner_id, course_id, type, origin, body)
    values (v_owner, v_course, 'flashcard', 'inspirado', '{"front":"a","back":"b"}');
    raise exception 'guardó un ítem sin cita';
  exception when check_violation then null;
  end;
end $$;

-- test_study_isolation: Caro no ve nada de Dani y no puede repasar sus tarjetas.
set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false); end $$;
do $$ begin
  assert (select count(*) from public.study_plans) = 0, 'Caro ve planes ajenos';
  assert (select count(*) from public.study_items) = 0, 'Caro ve ítems ajenos';
  assert (select count(*) from public.card_schedule) = 0, 'Caro ve tarjetas ajenas';
  assert (select count(*) from public.mock_exams) = 0, 'Caro ve simulacros ajenos';
  begin
    insert into public.reviews (study_item_id, grade, ease, interval_days, reps, due_at)
    values (current_setting('test.card')::uuid, 3, 2.5, 1, 1, now() + interval '1 day');
    raise exception 'Caro repasó una tarjeta ajena';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.mock_attempts (mock_exam_id) values (current_setting('test.mock')::uuid);
    raise exception 'Caro empezó un simulacro ajeno';
  exception when insufficient_privilege then null;
  end;
end $$;

-- test_reviews_and_schedule: la tarjeta nueva vence ya; tras repasar, vence cuando diga el repaso.
do $$ begin perform set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false); end $$;
do $$ begin
  assert (select count(*) from public.card_schedule where due_at <= now()) = 1, 'la tarjeta nueva debería vencer ya';
  insert into public.reviews (study_item_id, grade, ease, interval_days, reps, due_at)
  values (current_setting('test.card')::uuid, 3, 2.5, 3, 1, now() + interval '3 days');
  assert (select count(*) from public.card_schedule where due_at <= now()) = 0, 'el repaso no movió la fecha';
  assert (select reps from public.card_schedule) = 1, 'no tomó el último repaso';
  begin
    insert into public.reviews (study_item_id, grade, ease, interval_days, reps, due_at)
    values (current_setting('test.mcq')::uuid, 3, 2.5, 1, 1, now());
    raise exception 'repasó una pregunta que no es flashcard';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.reviews (study_item_id, grade, ease, interval_days, reps, due_at)
    values (current_setting('test.card')::uuid, 5, 2.5, 1, 1, now());
    raise exception 'aceptó una nota fuera de 1-4';
  exception when check_violation then null;
  end;
  -- El estudiante no puede escribir ítems ni simulacros: eso lo hace el worker.
  begin
    insert into public.study_items (owner_id, course_id, type, origin, body)
    values (auth.uid(), current_setting('test.cd')::uuid, 'flashcard', 'inspirado', '{}');
    raise exception 'el estudiante escribió un ítem';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.study_items set body = '{"front":"x"}' where id = current_setting('test.card')::uuid;
    raise exception 'el estudiante cambió el contenido de un ítem';
  exception when insufficient_privilege then null;
  end;
  -- Sí puede bloquear un ítem y corregir su plan.
  update public.study_items set blocked = true where id = current_setting('test.card')::uuid;
  assert (select count(*) from public.card_schedule) = 0, 'una tarjeta bloqueada sigue en el repaso';
  update public.study_items set blocked = false where id = current_setting('test.card')::uuid;
  update public.study_plans set domain = 'ciencias_exactas', edited_at = now();
  assert (select domain from public.study_plans) = 'ciencias_exactas', 'no corrigió el plan';
end $$;

-- test_submit_attempt: corrige opción múltiple, deja la abierta para autoevaluar, no se reenvía.
do $$
declare v_att uuid; r public.mock_attempts;
begin
  insert into public.mock_attempts (mock_exam_id) values (current_setting('test.mock')::uuid) returning id into v_att;
  begin
    update public.mock_attempts set score = 100 where id = v_att;
    raise exception 'el estudiante se puso la nota';
  exception when insufficient_privilege then null;
  end;
  r := public.submit_attempt(v_att, jsonb_build_object(current_setting('test.mcq'), 'Riñón'));
  assert r.score = 1 and r.max_score = 1, 'nota incorrecta';
  assert (r.grading -> current_setting('test.mcq') ->> 'correct')::boolean, 'no marcó la correcta';
  assert jsonb_typeof(r.grading -> (select study_item_id::text from public.mock_questions where position = 2) -> 'correct') = 'null',
    'la abierta no debería corregirse sola';
  begin
    perform public.submit_attempt(v_att, '{}'::jsonb);
    raise exception 'se reenvió un intento';
  exception when sqlstate 'EI409' then null;
  end;
end $$;

-- Caro no puede enviar el intento de Dani.
do $$ begin perform set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false); end $$;
do $$ begin
  begin
    perform public.submit_attempt((select id from public.mock_attempts limit 1), '{}'::jsonb);
    raise exception 'Caro envió un intento ajeno';
  exception when sqlstate 'EI404' then null;
  end;
end $$;
reset role;

-- test_source_deleted (REQ-016): al borrar el archivo, los ítems quedan sin cita y marcados.
do $$ begin
  delete from public.uploads where id = current_setting('test.up')::uuid;
  assert (select count(*) from public.study_items where owner_id = '55555555-5555-5555-5555-555555555555') = 3,
    'borrar el archivo borró los ítems';
  assert (select bool_and(source_deleted and source_quote is null and source_chunk_id is null)
          from public.study_items where owner_id = '55555555-5555-5555-5555-555555555555'),
    'los ítems conservan la cita de un archivo borrado';
end $$;

-- Borrar la materia borra todo lo que cuelga de ella.
do $$ begin
  delete from public.courses where id = current_setting('test.cd')::uuid;
  assert (select count(*) from public.study_items where owner_id = '55555555-5555-5555-5555-555555555555') = 0, 'quedaron ítems';
  assert (select count(*) from public.mock_exams where owner_id = '55555555-5555-5555-5555-555555555555') = 0, 'quedaron simulacros';
  assert (select count(*) from public.study_plans where owner_id = '55555555-5555-5555-5555-555555555555') = 0, 'quedaron planes';
  assert (select count(*) from public.jobs where course_id = current_setting('test.cd')::uuid) = 0, 'quedaron trabajos';
end $$;
