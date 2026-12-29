-- Tests del camino al examen (20261229170000): foto del inicio del día, cierre y aislamiento.
\set ON_ERROR_STOP 1
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('eeeeeeee-1111-4111-8111-111111111111', 'ines.examen@example.test',
   '{"display_name":"Ines","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}'),
  ('eeeeeeee-2222-4222-8222-222222222222', 'saul.examen@example.test',
   '{"display_name":"Saul","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');

do $$
declare v_o uuid := 'eeeeeeee-1111-4111-8111-111111111111'; v_c uuid; v_t uuid; v_t2 uuid; v_u uuid; v_i uuid; k integer;
begin
  insert into public.courses (owner_id, name) values (v_o, 'Anatomía') returning id into v_c;
  assert (select exam_since from public.courses where id = v_c) is null, 'sin fecha no hay camino';
  insert into public.uploads (owner_id, course_id, file_name, object_key, bytes, kind, status, pages)
  values (v_o, v_c, 'e.pdf', 'k-examen', 10, 'apuntes', 'listo', 1) returning id into v_u;
  insert into public.topics (owner_id, course_id, name, position) values (v_o, v_c, 'Primero', 1) returning id into v_t;
  insert into public.topics (owner_id, course_id, name, position) values (v_o, v_c, 'Segundo', 2) returning id into v_t2;
  perform set_config('e.c', v_c::text, false); perform set_config('e.t', v_t::text, false); perform set_config('e.t2', v_t2::text, false);
  for k in 1..4 loop
    insert into public.study_items (owner_id, course_id, topic_id, type, origin, body, source_upload_id, source_page, source_quote)
    values (v_o, v_c, v_t, 'mcq', 'inspirado', '{"front":"q","back":"sí","options":["sí","no"]}', v_u, 1, 'cita literal del material') returning id into v_i;
    perform set_config('e.q' || k, v_i::text, false);
    insert into public.study_items (owner_id, course_id, topic_id, type, origin, body, source_upload_id, source_page, source_quote)
    values (v_o, v_c, v_t, 'flashcard', 'inspirado', '{"front":"q","back":"a"}', v_u, 1, 'cita literal del material') returning id into v_i;
    perform set_config('e.f' || k, v_i::text, false);
  end loop;
end $$;

set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', 'eeeeeeee-1111-4111-8111-111111111111', false); end $$;

do $$
declare c uuid := current_setting('e.c')::uuid; s jsonb; v_today date := (now() at time zone 'America/Lima')::date;
begin
  update public.courses set exam_date = v_today + 10, exam_minutes = 60, exam_days = '{1,3,5}' where id = c;
  s := public.exam_state(c);
  assert (s ->> 'since')::date = v_today and (s ->> 'minutes')::int = 60 and s -> 'days' = '[1, 3, 5]', 'ajustes: ' || s;
  assert jsonb_array_length(s -> 'topics') = 2 and s #>> '{topics,0,name}' = 'Primero' and (s #>> '{topics,0,questions}')::int = 4, 'temas: ' || s;
  -- Lo de hoy no cambia la foto del tema; a la tercera respuesta distinta cuenta como trabajado.
  perform public.record_practice(current_setting('e.q1')::uuid, 'no');
  perform public.record_practice(current_setting('e.q1')::uuid, 'no');
  perform public.record_practice(current_setting('e.q2')::uuid, 'no');
  s := public.exam_state(c);
  assert (s #>> '{topics,0,answers}')::int = 0 and not (s #>> '{topics,0,done}')::boolean, 'contó repetir la misma: ' || s;
  perform public.record_practice(current_setting('e.q3')::uuid, 'sí');
  s := public.exam_state(c);
  assert (s #>> '{topics,0,done}')::boolean and (s #>> '{topics,0,sessions}')::int = 0, 'no quedó hecho: ' || s;
  assert s -> 'active_days' = jsonb_build_array(v_today), 'actividad: ' || s;
  begin
    update public.courses set exam_days = '{}' where id = c; raise exception 'aceptó cero días';
  exception when check_violation then null; end;
  begin
    update public.courses set exam_since = v_today - 30 where id = c; raise exception 'dejó cambiar exam_since';
  exception when insufficient_privilege then null; end;
  -- Antes del examen no se puede cerrar.
  begin
    perform public.close_exam(c, 'mejor'); raise exception 'cerró un examen futuro';
  exception when sqlstate 'EI422' then null; end;
end $$;

-- Las mismas respuestas, hechas hace dos días: ahora sí miden, igual que topic_strength.
reset role;
update public.practice_answers set answered_at = now() - interval '2 days' where owner_id = 'eeeeeeee-1111-4111-8111-111111111111';
insert into public.reviews (owner_id, study_item_id, grade, ease, interval_days, reps, due_at, reviewed_at)
values ('eeeeeeee-1111-4111-8111-111111111111', current_setting('e.f1')::uuid, 3, 2.5, 1, 1, now(), now() - interval '2 days');
update public.courses set exam_since = exam_since - 5 where id = current_setting('e.c')::uuid;
set role authenticated;
do $$
declare c uuid := current_setting('e.c')::uuid; s jsonb; v record; r public.exam_results; v_today date := (now() at time zone 'America/Lima')::date;
begin
  s := public.exam_state(c);
  select measured, answers into v from public.topic_strength where topic_id = current_setting('e.t')::uuid;
  assert (s #>> '{topics,0,measured}')::numeric = v.measured and (s #>> '{topics,0,answers}')::int = v.answers, format('mide distinto: %s %s', s, v);
  assert (s #>> '{topics,0,sessions}')::int = 1 and not (s #>> '{topics,0,done}')::boolean, 'sesiones: ' || s;
  -- Mover la fecha conserva desde cuándo se prepara.
  update public.courses set exam_date = v_today where id = c;
  assert (select exam_since from public.courses where id = c) = v_today - 5, 'perdió el inicio';

  r := public.close_exam(c, 'peor', 11, 20, ' Entró mucho de esto ', array[current_setting('e.t2')::uuid, gen_random_uuid()]);
  assert r.hard_topics = array['Segundo'] and r.note = 'Entró mucho de esto' and r.exam_date = v_today, 'cierre: ' || r;
  assert (select belief from public.learner_topics where topic_id = current_setting('e.t2')::uuid) = 'flojo', 'no marcó el tema';
  r := public.close_exam(c, 'esperado');
  assert (select count(*) from public.exam_results) = 1 and r.score is null, 'corregir duplicó el cierre';
  assert (public.exam_state(c) ->> 'closed')::boolean, 'no figura cerrado';
  begin
    perform public.close_exam(c, 'mejor', 21, 20); raise exception 'aceptó 21 de 20';
  exception when sqlstate 'EI422' then null; end;
  begin
    perform public.close_exam(c, 'mejor', 15); raise exception 'aceptó nota sin máximo';
  exception when sqlstate 'EI422' then null; end;
  begin
    insert into public.exam_results (course_id, exam_date, feeling) values (c, v_today, 'mejor'); raise exception 'escritura directa';
  exception when insufficient_privilege then null; end;
end $$;

-- Cerrado el examen de hoy, la fecha del siguiente empieza un camino nuevo.
do $$ declare c uuid := current_setting('e.c')::uuid; v_today date := (now() at time zone 'America/Lima')::date; begin
  update public.courses set exam_date = v_today + 30 where id = c;
  assert (select exam_since from public.courses where id = c) = v_today, 'el examen siguiente heredó el inicio';
end $$;

-- Otra cuenta no ve ni cierra nada.
do $$ begin perform set_config('request.jwt.claim.sub', 'eeeeeeee-2222-4222-8222-222222222222', false); end $$;
do $$ begin
  assert public.exam_state(current_setting('e.c')::uuid) is null, 've el camino ajeno';
  assert not exists (select 1 from public.exam_results), 've cierres ajenos';
  begin
    perform public.close_exam(current_setting('e.c')::uuid, 'mejor'); raise exception 'cerró un examen ajeno';
  exception when sqlstate 'EI404' then null; end;
end $$;
reset role;

-- Un examen nuevo, pasado el anterior, empieza de cero.
do $$ declare v_today date := (now() at time zone 'America/Lima')::date; begin
  update public.courses set exam_date = v_today - 1 where id = current_setting('e.c')::uuid;
  update public.courses set exam_date = v_today + 20 where id = current_setting('e.c')::uuid;
  assert (select exam_since from public.courses where id = current_setting('e.c')::uuid) = v_today, 'arrastró el inicio anterior';
end $$;
delete from auth.users where id in ('eeeeeeee-1111-4111-8111-111111111111', 'eeeeeeee-2222-4222-8222-222222222222');
