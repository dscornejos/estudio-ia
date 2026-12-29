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
  values (v_owner, current_setting('test.cd')::uuid, 'fisio.pdf', 'k', 1000, 'apuntes', 'procesando', 2)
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

-- test_enqueue_requires_ready_upload: trozos de un archivo aún procesando no cuentan.
set role authenticated;
do $$ begin
  begin
    perform public.enqueue_generation(current_setting('test.cd')::uuid, 'plan', '{}');
    raise exception 'encoló con el archivo aún procesando';
  exception when sqlstate 'EI409' then null;
  end;
end $$;
reset role;
update public.uploads set status = 'listo' where id = current_setting('test.up')::uuid;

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
  v_b := public.enqueue_generation(current_setting('test.cd')::uuid, 'flashcards', '{"count": 5}');
  assert v_a = v_b, 'la misma petición creó dos trabajos';
  begin
    perform public.enqueue_generation(current_setting('test.cd')::uuid, 'flashcards', '{"count": 7}');
    raise exception 'aceptó otra generación distinta en curso';
  exception when sqlstate 'EI423' then null;
  end;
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

-- El worker (service_role, sin privilegios de superusuario) guarda un plan, ítems y un simulacro.
set role service_role;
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
reset role;

-- test_study_isolation: Caro no ve nada de Dani y no puede repasar sus tarjetas.
set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false); end $$;
do $$ begin
  assert (select count(*) from public.study_plans) = 0, 'Caro ve planes ajenos';
  assert (select count(*) from public.study_items) = 0, 'Caro ve ítems ajenos';
  assert (select count(*) from public.card_schedule) = 0, 'Caro ve tarjetas ajenas';
  assert (select count(*) from public.mock_exams) = 0, 'Caro ve simulacros ajenos';
  begin
    perform public.record_review(current_setting('test.card')::uuid, 3);
    raise exception 'Caro repasó una tarjeta ajena';
  exception when sqlstate 'EI404' then null;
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
  -- SM-2 como web/lib/study/scheduler.ts: bien → 1 día; bien → 3 días; fácil → round(3 * 2.65 * 1.3) = 10.
  assert (public.record_review(current_setting('test.card')::uuid, 3)).interval_days = 1, 'primer repaso';
  assert (public.record_review(current_setting('test.card')::uuid, 3)).interval_days = 3, 'segundo repaso';
end $$;
-- El tercero, a su tiempo: repasar muy adelantado no hace crecer el intervalo (ver aprendizaje.test.sql).
reset role;
update public.reviews set reviewed_at = reviewed_at - interval '3 days', due_at = due_at - interval '3 days'
where study_item_id = current_setting('test.card')::uuid;
set role authenticated;
do $$ begin
  assert (public.record_review(current_setting('test.card')::uuid, 4)).interval_days = 10, 'tercer repaso (fácil)';
  assert (select count(*) from public.card_schedule where due_at <= now()) = 0, 'el repaso no movió la fecha';
  assert (select reps from public.card_schedule) = 3, 'no tomó el último repaso';
  assert (public.record_review(current_setting('test.card')::uuid, 1)).reps = 0, 'otra vez reinicia';
  begin
    perform public.record_review(current_setting('test.mcq')::uuid, 3);
    raise exception 'repasó una pregunta que no es flashcard';
  exception when sqlstate 'EI404' then null;
  end;
  begin
    perform public.record_review(current_setting('test.card')::uuid, 5);
    raise exception 'aceptó una nota fuera de 1-4';
  exception when sqlstate 'EI422' then null;
  end;
  begin
    insert into public.reviews (study_item_id, grade, ease, interval_days, reps, due_at)
    values (current_setting('test.card')::uuid, 3, 2.5, 36500, 1, now() + interval '100 years');
    raise exception 'el estudiante escribió un repaso a mano';
  exception when insufficient_privilege then null;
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
  begin
    perform public.record_review(current_setting('test.card')::uuid, 3);
    raise exception 'repasó una tarjeta bloqueada';
  exception when sqlstate 'EI404' then null;
  end;
  update public.study_items set blocked = false where id = current_setting('test.card')::uuid;
  update public.study_plans set domain = 'ciencias_exactas', edited_at = now();
  assert (select domain from public.study_plans) = 'ciencias_exactas', 'no corrigió el plan';
end $$;

-- test_item_topic_must_be_own: no se puede asignar un tema de otra cuenta.
reset role;
with c as (
  insert into public.courses (owner_id, name) values ('44444444-4444-4444-4444-444444444444', 'Química de Caro') returning id)
insert into public.topics (owner_id, course_id, name)
select '44444444-4444-4444-4444-444444444444', id, 'Tema de Caro' from c;
select set_config('test.topic_caro', id::text, false) from public.topics where name = 'Tema de Caro' \g /dev/null
set role authenticated;
do $$ begin
  begin
    update public.study_items set topic_id = current_setting('test.topic_caro')::uuid
    where id = current_setting('test.card')::uuid;
    raise exception 'asignó un tema ajeno';
  exception when insufficient_privilege then null;
  end;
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

-- test_submit_attempt_late: el plazo lo controla el servidor (time_limit_min + 2 min de gracia).
do $$
declare v_att uuid; r public.mock_attempts;
begin
  insert into public.mock_attempts (mock_exam_id) values (current_setting('test.mock')::uuid) returning id into v_att;
  perform set_config('test.att_late', v_att::text, false);
  r := public.submit_attempt(v_att, '{}'::jsonb);
  assert not r.late, 'un intento a tiempo quedó como tardío';
  insert into public.mock_attempts (mock_exam_id) values (current_setting('test.mock')::uuid) returning id into v_att;
  perform set_config('test.att_late', v_att::text, false);
end $$;
reset role;
update public.mock_attempts set started_at = now() - interval '6 hours' where id = current_setting('test.att_late')::uuid;
set role authenticated;
do $$
declare r public.mock_attempts;
begin
  r := public.submit_attempt(current_setting('test.att_late')::uuid, '{}'::jsonb);
  assert r.late and r.submitted_at is not null, 'no marcó el intento fuera de plazo';
end $$;

-- test_submit_attempt_blocked: una pregunta bloqueada no se corrige ni suma al máximo.
do $$
declare v_att uuid; r public.mock_attempts;
begin
  update public.study_items set blocked = true where id = current_setting('test.mcq')::uuid;
  insert into public.mock_attempts (mock_exam_id) values (current_setting('test.mock')::uuid) returning id into v_att;
  r := public.submit_attempt(v_att, jsonb_build_object(current_setting('test.mcq'), 'Riñón'));
  assert r.max_score = 0 and not (r.grading ? current_setting('test.mcq')), 'corrigió una pregunta bloqueada';
  update public.study_items set blocked = false where id = current_setting('test.mcq')::uuid;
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

-- Reprocesar el archivo (se borran y recrean los trozos) no quita la cita.
do $$ begin
  delete from public.chunks where upload_id = current_setting('test.up')::uuid;
  assert (select bool_and(not source_deleted and source_quote is not null and source_chunk_id is null)
          from public.study_items where owner_id = '55555555-5555-5555-5555-555555555555'),
    'reprocesar el archivo quitó las citas';
end $$;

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

-- test_study_preferences: cada cuenta lee y escribe solo las suyas, y solo con opciones cerradas.
set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false); end $$;
insert into public.study_preferences (difficulty, daily_cards) values ('avanzado', 20);
do $$ begin
  begin
    update public.study_preferences set focus = 'texto libre';
    raise exception 'aceptó un enfoque desconocido';
  exception when check_violation then null;
  end;
  begin
    insert into public.study_preferences (owner_id) values ('44444444-4444-4444-4444-444444444444');
    raise exception 'escribió preferencias de otra cuenta';
  exception when insufficient_privilege then null;
  end;
  insert into public.courses (name) values ('Curso con examen');
  update public.courses set exam_date = '2027-01-15' where name = 'Curso con examen';
  if not found then raise exception 'no pudo guardar su fecha de examen'; end if;
end $$;
do $$ begin perform set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false); end $$;
do $$ begin
  if exists (select 1 from public.study_preferences) then raise exception 'leyó preferencias ajenas'; end if;
end $$;
reset role;
