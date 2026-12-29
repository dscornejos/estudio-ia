-- Tests de DU-07 (tutor). Corre después de study.test.sql. Crea a Eva (7777…) y a Fer (8888…).
\set ON_ERROR_STOP 1
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('77777777-7777-7777-7777-777777777777', 'eva@example.test',
   '{"display_name":"Eva","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}'),
  ('7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a', 'fer@example.test',
   '{"display_name":"Fer","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');
do $$
declare v_owner uuid := '77777777-7777-7777-7777-777777777777'; v_c uuid; v_u uuid; v_u2 uuid;
begin
  insert into public.courses (owner_id, name) values (v_owner, 'Anatomía') returning id into v_c;
  perform set_config('test.tc', v_c::text, false);
  insert into public.uploads (owner_id, course_id, file_name, object_key, bytes, kind, status)
  values (v_owner, v_c, 'corazon.pdf', 'tk1', 10, 'apuntes', 'procesando') returning id into v_u;
  insert into public.uploads (owner_id, course_id, file_name, object_key, bytes, kind, status)
  values (v_owner, v_c, 'otro.pdf', 'tk2', 10, 'apuntes', 'procesando') returning id into v_u2;
  perform set_config('test.tu', v_u::text, false);
  insert into public.chunks (owner_id, course_id, upload_id, chunk_index, page_start, page_end, content) values
    (v_owner, v_c, v_u, 0, 1, 1, 'Introducción al estudio del cuerpo y la sangre.'),
    (v_owner, v_c, v_u, 1, 2, 2, 'El corazón tiene cuatro cavidades y la sangre pasa por ellas.'),
    (v_owner, v_c, v_u, 2, 3, 3, 'La sangre lleva oxígeno. La sangre lleva nutrientes. La sangre circula.'),
    (v_owner, v_c, v_u2, 0, 1, 1, 'La nefrona filtra el plasma en el riñón.');
end $$;

set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '77777777-7777-7777-7777-777777777777', false); end $$;

-- test_ask_requires_ready_material
do $$ begin
  begin
    perform public.ask_tutor(current_setting('test.tc')::uuid, null, null, 'explicar', '¿Qué es?');
    raise exception 'debió exigir material listo';
  exception when sqlstate 'EI409' then null;
  end;
end $$;
reset role;
update public.uploads set status = 'listo' where object_key in ('tk1', 'tk2');

-- test_ask: validación, hilo nuevo, una respuesta en curso por conversación.
set role authenticated;
do $$
declare r record; r2 record;
begin
  begin
    perform public.ask_tutor(current_setting('test.tc')::uuid, null, null, 'explicar', E' \n ');
    raise exception 'aceptó un mensaje vacío';
  exception when sqlstate 'EI422' then null;
  end;
  begin
    perform public.ask_tutor(current_setting('test.tc')::uuid, null, null, 'otro', 'hola');
    raise exception 'aceptó un modo desconocido';
  exception when sqlstate 'EI422' then null;
  end;
  begin
    perform public.ask_tutor(current_setting('test.tc')::uuid, null, gen_random_uuid(), 'explicar', 'hola');
    raise exception 'aceptó un ítem inexistente';
  exception when sqlstate 'EI404' then null;
  end;
  select * into r from public.ask_tutor(current_setting('test.tc')::uuid, null, null, 'explicar', '¿Cuántas cavidades tiene?');
  perform set_config('test.tt', r.thread_id::text, false);
  perform set_config('test.tm', r.message_id::text, false);
  assert (select count(*) from public.tutor_messages where thread_id = r.thread_id) = 2, 'faltan mensajes';
  begin
    perform public.ask_tutor(current_setting('test.tc')::uuid, r.thread_id, null, 'explicar', 'otra');
    raise exception 'aceptó otra pregunta con una en curso';
  exception when sqlstate 'EI423' then null;
  end;
  perform public.ask_tutor(current_setting('test.tc')::uuid, null, null, 'guiar', 'dos');
  perform public.ask_tutor(current_setting('test.tc')::uuid, null, null, 'guiar', 'tres');
  begin
    perform public.ask_tutor(current_setting('test.tc')::uuid, null, null, 'guiar', 'cuatro');
    raise exception 'aceptó más de tres en curso por cuenta';
  exception when sqlstate 'EI423' then null;
  end;
  delete from public.tutor_threads where id <> r.thread_id;
end $$;

-- test_student_cannot_write_replies: ni la cola ni la respuesta ni la búsqueda del worker.
do $$ begin
  begin
    update public.tutor_messages set reply = '{}' where true;
    raise exception 'el estudiante escribió una respuesta';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.claim_tutor_message();
    raise exception 'el estudiante tomó la cola';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.finish_tutor_message(current_setting('test.tm')::uuid, 0, '{}', '');
    raise exception 'el estudiante cerró un mensaje';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.tutor_search('77777777-7777-7777-7777-777777777777', current_setting('test.tc')::uuid, 'x');
    raise exception 'el estudiante usó la búsqueda del worker';
  exception when insufficient_privilege then null;
  end;
end $$;

-- test_isolation: otra cuenta no ve, no escribe, no reintenta, no guarda, no borra.
do $$ begin perform set_config('request.jwt.claim.sub', '7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a', false); end $$;
do $$
declare v_n integer;
begin
  assert (select count(*) from public.tutor_threads) = 0, 've conversaciones ajenas';
  assert (select count(*) from public.tutor_messages) = 0, 've mensajes ajenos';
  begin
    perform public.ask_tutor(current_setting('test.tc')::uuid, current_setting('test.tt')::uuid, null, 'explicar', 'hola');
    raise exception 'escribió en un curso ajeno';
  exception when sqlstate 'EI404' then null;
  end;
  begin
    perform public.retry_tutor_message(current_setting('test.tm')::uuid);
    raise exception 'reintentó un mensaje ajeno';
  exception when sqlstate 'EI404' then null;
  end;
  begin
    perform public.save_tutor_card(current_setting('test.tm')::uuid);
    raise exception 'guardó una tarjeta ajena';
  exception when sqlstate 'EI404' then null;
  end;
  delete from public.tutor_threads where id = current_setting('test.tt')::uuid;
  get diagnostics v_n = row_count;
  assert v_n = 0, 'borró una conversación ajena';
end $$;

-- test_search: términos sueltos, prefijo (cavidad → cavidades), IDF y relleno.
reset role;
set role service_role;
do $$
declare v_owner uuid := '77777777-7777-7777-7777-777777777777'; v_c uuid := current_setting('test.tc')::uuid;
begin
  assert (select content from public.tutor_search(v_owner, v_c, 'explícame qué es una cavidad en la sangre') limit 1) like '%cuatro cavidades%',
    'el término raro no ganó al frecuente';
  assert (select count(*) from public.tutor_search(v_owner, v_c, 'zzz')) = 4, 'no rellenó con el inicio del material';
  assert (select max(score) from public.tutor_search(v_owner, v_c, 'zzz')) = 0, 'puntuó sin coincidencias';
  assert (select content from public.tutor_search(v_owner, v_c, '¿y por qué?', 'nefrona') limit 1) like '%nefrona%', 'ignoró el contexto';
  assert (select count(*) from public.tutor_search(v_owner, v_c, 'sangre', '', 2)) = 2, 'ignoró el límite';
  perform public.tutor_search(v_owner, v_c, E'O''Brien \\ a:* & | ! ( <-> "x', E'''\\');
  assert (select count(*) from public.tutor_search('7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a', v_c, 'sangre')) = 0, 'encontró material ajeno';
end $$;

-- test_queue_and_finish
do $$
declare m public.tutor_messages; v_cite jsonb;
begin
  select * into m from public.claim_tutor_message();
  assert m.id = current_setting('test.tm')::uuid and m.status = 'en_curso' and m.attempts = 1, 'no tomó el mensaje';
  assert not exists (select 1 from public.claim_tutor_message()), 'tomó dos veces el mismo';
  v_cite := jsonb_build_object('upload_id', current_setting('test.tu'), 'page', 2, 'quote', 'El corazón tiene cuatro cavidades',
    'chunk_id', (select id from public.chunks where upload_id = current_setting('test.tu')::uuid and chunk_index = 1));
  assert not public.finish_tutor_message(m.id, 9, '{"citations": []}', 'x'), 'aceptó a un worker que ya no tiene el mensaje';
  assert public.finish_tutor_message(m.id, 1, jsonb_build_object(
    'card', '{"front": "¿Cuántas cavidades?", "back": "Cuatro", "cite": 0}'::jsonb,
    'citations', jsonb_build_array(v_cite, jsonb_build_object('upload_id', gen_random_uuid(), 'page', 1, 'quote', 'x'))), 'm'), 'no guardó';
  assert (select reply -> 'citations' -> 1 from public.tutor_messages where id = m.id) = '{"deleted": true}', 'guardó la cita de un archivo borrado';
end $$;
reset role;

-- test_save_card: con cita, tema heredado de la misma página, idempotente y visible en los repasos.
do $$
declare v_o uuid := '77777777-7777-7777-7777-777777777777'; v_c uuid := current_setting('test.tc')::uuid; v_t uuid; v_other uuid; v_item uuid;
begin
  insert into public.topics (owner_id, course_id, name) values (v_o, v_c, 'Cavidades') returning id into v_t;
  insert into public.topics (owner_id, course_id, name) values (v_o, v_c, 'Sangre') returning id into v_other;
  perform set_config('test.topic', v_t::text, false);
  insert into public.study_items (owner_id, course_id, topic_id, type, origin, body, source_chunk_id, source_upload_id, source_page, source_quote)
  select v_o, v_c, x.t, 'open', 'inspirado', '{"front":"¿Qué tiene el corazón?","back":"Cavidades"}', c.id, c.upload_id, x.p, 'El corazón tiene cuatro cavidades'
  from (values (v_t, 2), (v_t, 2), (v_other, 2), (v_other, 3), (v_other, 3), (v_other, 3)) x(t, p)
  join public.chunks c on c.upload_id = current_setting('test.tu')::uuid and c.page_start = x.p;
  assert public.tutor_card_topic(v_c, null, current_setting('test.tu')::uuid, 2, '') = v_t, 'no eligió el tema más frecuente de la página';
  assert public.tutor_card_topic(v_c, null, current_setting('test.tu')::uuid, 1, 'El riñón') is null, 'inventó un tema';
  assert public.tutor_card_topic(v_c, null, current_setting('test.tu')::uuid, 1, 'Las cavidades del corazón') = v_t, 'no reconoció el tema nombrado';
  select id into v_item from public.study_items where topic_id = v_other limit 1;
  assert public.tutor_card_topic(v_c, v_item, current_setting('test.tu')::uuid, 2, '') = v_other, 'no usó el tema de la pregunta de partida';
  assert not has_function_privilege('authenticated', 'public.tutor_card_topic(uuid, uuid, uuid, integer, text)', 'execute'), 'función interna expuesta';
end $$;
set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '77777777-7777-7777-7777-777777777777', false); end $$;
do $$
declare v_a uuid; v_b uuid;
begin
  v_a := public.save_tutor_card(current_setting('test.tm')::uuid);
  v_b := public.save_tutor_card(current_setting('test.tm')::uuid);
  assert v_a = v_b, 'duplicó la tarjeta';
  assert (select source_page = 2 and source_quote is not null and body ->> 'back' = 'Cuatro' from public.study_items where id = v_a), 'tarjeta sin cita';
  assert exists (select 1 from public.card_schedule where study_item_id = v_a), 'no entra en los repasos';
  assert (select topic_id from public.study_items where id = v_a) = current_setting('test.topic')::uuid, 'tarjeta sin tema';
  begin
    perform public.retry_tutor_message(current_setting('test.tm')::uuid);
    raise exception 'reintentó una respuesta terminada';
  exception when sqlstate 'EI409' then null;
  end;
end $$;

-- test_retry_and_abandon
do $$
declare r record;
begin
  select * into r from public.ask_tutor(current_setting('test.tc')::uuid, current_setting('test.tt')::uuid, null, 'guiar', 'otra');
  perform set_config('test.tm2', r.message_id::text, false);
end $$;
reset role;
update public.tutor_messages set status = 'en_curso', attempts = 2, locked_at = now() - interval '4 minutes' where id = current_setting('test.tm2')::uuid;
select count(*) from public.claim_tutor_message() \g /dev/null
do $$ begin
  assert (select status = 'error' and error_code = 'abandonado' from public.tutor_messages where id = current_setting('test.tm2')::uuid), 'no cerró el abandonado';
end $$;
set role authenticated;
do $$ begin
  perform public.retry_tutor_message(current_setting('test.tm2')::uuid);
  assert (select status from public.tutor_messages where id = current_setting('test.tm2')::uuid) = 'pendiente', 'no reintentó';
end $$;
reset role;

-- test_retry_respects_account_limit: reintentar no salta el tope de tres respuestas en curso.
do $$
declare v_o uuid := '77777777-7777-7777-7777-777777777777'; v_t uuid; v_m uuid;
begin
  for i in 1..3 loop
    insert into public.tutor_threads (owner_id, course_id, title) values (v_o, current_setting('test.tc')::uuid, 'límite') returning id into v_t;
    insert into public.tutor_messages (thread_id, owner_id, role, mode, status) values (v_t, v_o, 'tutor', 'guiar', case when i = 3 then 'error' else 'pendiente' end) returning id into v_m;
  end loop;
  perform set_config('test.tm3', v_m::text, false);
end $$;
set role authenticated;
do $$ begin
  begin
    perform public.retry_tutor_message(current_setting('test.tm3')::uuid);
    raise exception 'superó el tope con un reintento';
  exception when sqlstate 'EI423' then null;
  end;
end $$;
reset role;
delete from public.tutor_threads where title = 'límite';

-- test_upload_deleted (REQ-016): la cita desaparece de la conversación y la tarjeta ya no se puede guardar.
update public.tutor_messages set card_item_id = null where id = current_setting('test.tm')::uuid;
delete from public.uploads where id = current_setting('test.tu')::uuid;
do $$ begin
  assert (select reply -> 'citations' -> 0 from public.tutor_messages where id = current_setting('test.tm')::uuid) = '{"deleted": true}', 'la cita sobrevivió al archivo';
end $$;
set role authenticated;
do $$ begin
  begin
    perform public.save_tutor_card(current_setting('test.tm')::uuid);
    raise exception 'guardó una tarjeta sin fuente';
  exception when sqlstate 'EI409' then null;
  end;
end $$;
reset role;
