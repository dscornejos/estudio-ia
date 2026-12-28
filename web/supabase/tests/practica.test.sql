-- Tests de la práctica (20261228223000): registro, cuaderno de errores, temas flojos, simulacro con
-- preguntas existentes y encolado con opciones. Usa a Eva (6666…) y a Fer (7777…) como otra cuenta.
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('88888888-8888-8888-8888-888888888888', 'gala@example.test',
   '{"display_name":"Eva","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}'),
  ('99999999-9999-9999-9999-999999999999', 'ines@example.test',
   '{"display_name":"Fer","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');

do $$
declare v_o uuid := '88888888-8888-8888-8888-888888888888'; v_c uuid; v_u uuid; v_t uuid; v_t2 uuid; v_m uuid; v_i uuid; k integer;
begin
  insert into public.courses (owner_id, name) values (v_o, 'Cálculo') returning id into v_c;
  insert into public.uploads (owner_id, course_id, file_name, object_key, bytes, kind, status, pages)
  values (v_o, v_c, 'calc.pdf', 'k-practica', 10, 'apuntes', 'listo', 1) returning id into v_u;
  insert into public.chunks (owner_id, course_id, upload_id, chunk_index, page_start, page_end, content)
  values (v_o, v_c, v_u, 0, 1, 1, 'La derivada mide la razón de cambio instantánea.');
  insert into public.topics (owner_id, course_id, name) values (v_o, v_c, 'Derivadas') returning id into v_t;
  insert into public.topics (owner_id, course_id, name) values (v_o, v_c, 'Integrales') returning id into v_t2;
  perform set_config('t.c', v_c::text, false); perform set_config('t.t', v_t::text, false);
  for k in 1..5 loop
    insert into public.study_items (owner_id, course_id, topic_id, type, origin, body, source_upload_id, source_page, source_quote, in_mock)
    values (v_o, v_c, case when k <= 3 then v_t else v_t2 end, case when k = 2 then 'open' else 'mcq' end, 'inspirado',
            '{"front":"q","back":"sí","options":["sí","no"]}', v_u, 1, 'La derivada mide la razón', k <= 2) returning id into v_i;
    perform set_config('t.i' || k, v_i::text, false);
  end loop;
  insert into public.mock_exams (owner_id, course_id, title, time_limit_min) values (v_o, v_c, 'S1', 30) returning id into v_m;
  insert into public.mock_questions (mock_exam_id, position, owner_id, study_item_id)
  values (v_m, 1, v_o, current_setting('t.i1')::uuid), (v_m, 2, v_o, current_setting('t.i2')::uuid);
  perform set_config('t.m', v_m::text, false);
end $$;

set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '88888888-8888-8888-8888-888888888888', false); end $$;

-- Registro: la base corrige la opción múltiple; nadie escribe la tabla a mano.
do $$
declare r public.practice_answers;
begin
  r := public.record_practice(current_setting('t.i3')::uuid, 'no');
  assert r.score = 0, 'dio por buena una respuesta mala';
  begin
    perform public.record_practice(current_setting('t.i3')::uuid, null, 1);
    raise exception 'dejó autoevaluar una opción múltiple';
  exception when sqlstate 'EI422' then null; end;
  begin
    perform public.record_practice(current_setting('t.i2')::uuid, null, 0.7);
    raise exception 'aceptó una nota inventada';
  exception when sqlstate 'EI422' then null; end;
  begin
    insert into public.practice_answers (owner_id, study_item_id, score) values (auth.uid(), current_setting('t.i3')::uuid, 1);
    raise exception 'escribió el registro a mano';
  exception when insufficient_privilege then null; end;
  assert (select count(*) from public.error_notebook) = 1, 'el fallo no entró al cuaderno';
  assert (select due_at <= now() and not recovering from public.error_notebook), 'el fallo debería tocar ya';
end $$;

-- Cuaderno: dos aciertos seguidos en el momento no bastan; con 2 días de separación, sale.
do $$ begin
  perform public.record_practice(current_setting('t.i3')::uuid, 'sí');
  perform public.record_practice(current_setting('t.i3')::uuid, 'sí');
  assert (select recovering and due_at > now() + interval '47 hours' from public.error_notebook), 'debería volver en 2 días';
end $$;
reset role;
update public.practice_answers set answered_at = answered_at - interval '3 days' where owner_id = '88888888-8888-8888-8888-888888888888';
set role authenticated;
do $$ begin
  perform public.record_practice(current_setting('t.i3')::uuid, 'sí');
  assert not exists (select 1 from public.error_notebook), 'no salió del cuaderno';
end $$;

-- Un intento en blanco no se registra; uno respondido sí, y la abierta se autoevalúa.
do $$
declare v_a uuid; r public.mock_attempts;
begin
  insert into public.mock_attempts (mock_exam_id) values (current_setting('t.m')::uuid) returning id into v_a;
  begin
    perform public.grade_open_answer(v_a, current_setting('t.i2')::uuid, 1);
    raise exception 'autoevaluó un intento sin enviar';
  exception when sqlstate 'EI404' then null; end;
  perform public.submit_attempt(v_a, '{}');
  assert not exists (select 1 from public.practice_answers where attempt_id = v_a), 'registró un intento en blanco';
  insert into public.mock_attempts (mock_exam_id) values (current_setting('t.m')::uuid) returning id into v_a;
  perform public.submit_attempt(v_a, jsonb_build_object(current_setting('t.i1'), 'no', current_setting('t.i2'), 'texto'));
  assert (select count(*) from public.practice_answers where attempt_id = v_a) = 1, 'debió registrar solo la corregida';
  r := public.grade_open_answer(v_a, current_setting('t.i2')::uuid, 0.5);
  r := public.grade_open_answer(v_a, current_setting('t.i2')::uuid, 1);
  assert (r.grading -> current_setting('t.i2') ->> 'self')::numeric = 1 and r.score = 0, 'autoevaluación mal guardada';
  assert (select count(*) from public.practice_answers where attempt_id = v_a) = 2, 'duplicó la autoevaluación';
  begin
    perform public.grade_open_answer(v_a, current_setting('t.i1')::uuid, 1);
    raise exception 'cambió la nota de una opción múltiple';
  exception when sqlstate 'EI422' then null; end;
end $$;

-- Fuerza por tema: última respuesta de cada pregunta (i1 mal, i2 bien, i3 bien).
do $$ begin
  assert (select strength = 0.667 and answers = 3 and name = 'Derivadas' from public.topic_strength), 'fuerza mal calculada';
end $$;

-- Simulacro con preguntas existentes.
do $$
declare v_m uuid;
begin
  begin
    perform public.create_bank_mock(current_setting('t.c')::uuid, 'errores', 10);
    raise exception 'armó un simulacro con una sola pregunta';
  exception when sqlstate 'EI409' then null; end;
  v_m := public.create_bank_mock(current_setting('t.c')::uuid, 'flojos', 10);
  assert (select count(*) from public.mock_questions where mock_exam_id = v_m) = 3, 'debió usar solo el tema flojo';
  v_m := public.create_bank_mock(current_setting('t.c')::uuid, 'mezcla', 4);
  assert (select count(*) from public.mock_questions where mock_exam_id = v_m) = 4, 'cantidad incorrecta';
  assert (select time_limit_min between 5 and 240 from public.mock_exams where id = v_m), 'tiempo fuera de rango';
  begin
    perform public.create_bank_mock(current_setting('t.c')::uuid, 'todo', 5);
    raise exception 'aceptó un origen desconocido';
  exception when sqlstate 'EI422' then null; end;
end $$;

-- Encolar con opciones: valida, guarda lo conocido y es idempotente.
do $$
declare a uuid; b uuid;
begin
  a := public.enqueue_practice(current_setting('t.c')::uuid, 'mock',
    jsonb_build_object('topic_id', current_setting('t.t'), 'difficulty', 'avanzado', 'like_exam', true, 'x', 1));
  assert (select params - 'count' = jsonb_build_object('focus_topic_id', current_setting('t.t'), 'difficulty', 'avanzado', 'like_exam', true)
          from public.jobs where id = a), 'parámetros mal guardados';
  b := public.enqueue_practice(current_setting('t.c')::uuid, 'mock',
    jsonb_build_object('topic_id', current_setting('t.t'), 'difficulty', 'avanzado', 'like_exam', true));
  assert a = b, 'no fue idempotente';
  begin
    perform public.enqueue_practice(current_setting('t.c')::uuid, 'mock', '{"focus":"flojos"}');
    raise exception 'encoló dos simulacros a la vez';
  exception when sqlstate 'EI423' then null; end;
  begin
    perform public.enqueue_practice(current_setting('t.c')::uuid, 'exercises', '{"difficulty":"imposible"}');
    raise exception 'aceptó una dificultad desconocida';
  exception when sqlstate 'EI422' then null; end;
  begin
    perform public.enqueue_practice(current_setting('t.c')::uuid, 'exercises', '{"count":21}');
    raise exception 'aceptó más de 20 ejercicios';
  exception when sqlstate 'EI422' then null; end;
end $$;

-- Fer no ve ni toca nada de Eva.
do $$ begin perform set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false); end $$;
do $$ begin
  assert not exists (select 1 from public.practice_answers), 've respuestas ajenas';
  assert not exists (select 1 from public.error_notebook), 've errores ajenos';
  assert not exists (select 1 from public.topic_strength), 've temas ajenos';
  begin
    perform public.record_practice(current_setting('t.i3')::uuid, 'sí');
    raise exception 'respondió una pregunta ajena';
  exception when sqlstate 'EI404' then null; end;
  begin
    perform public.create_bank_mock(current_setting('t.c')::uuid, 'mezcla', 5);
    raise exception 'usó una materia ajena';
  exception when sqlstate 'EI404' then null; end;
  begin
    perform public.enqueue_practice(current_setting('t.c')::uuid, 'mock', '{}');
    raise exception 'encoló en una materia ajena';
  exception when sqlstate 'EI404' then null; end;
end $$;
reset role;
do $$ begin
  assert not has_function_privilege('anon', 'public.record_practice(uuid, text, numeric)', 'execute'), 'anon puede registrar práctica';
  assert not has_function_privilege('authenticated', 'public.log_mock_answers()', 'execute'), 'log_mock_answers expuesta';
end $$;
-- Limpieza: el trabajo en cola estorbaría a los tests de claim_job. Borrar la materia borra su práctica.
delete from public.courses where id = current_setting('t.c')::uuid;
do $$ begin assert not exists (select 1 from public.practice_answers), 'quedó práctica de una materia borrada'; end $$;
