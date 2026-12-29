-- Tests de DU-10 (lector). Crea a Gil (9a9a…) y a Hana (9b9b…).
\set ON_ERROR_STOP 1
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a9a', 'gil@example.test',
   '{"display_name":"Gil","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}'),
  ('9b9b9b9b-9b9b-4b9b-8b9b-9b9b9b9b9b9b', 'hana@example.test',
   '{"display_name":"Hana","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');
do $$
declare v_owner uuid := '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a9a'; v_c uuid; v_u uuid; v_t uuid;
begin
  insert into public.courses (owner_id, name) values (v_owner, 'Cálculo') returning id into v_c;
  insert into public.topics (owner_id, course_id, name) values (v_owner, v_c, 'Laterales') returning id into v_t;
  insert into public.uploads (owner_id, course_id, file_name, object_key, bytes, kind, status, pages)
  values (v_owner, v_c, 'limites.pdf', 'lk1', 10, 'apuntes', 'listo', 2) returning id into v_u;
  insert into public.upload_texts (upload_id, page, owner_id, content) values
    (v_u, 1, v_owner, 'Sea 𝑓 continua. El límite existe si los laterales coinciden.'), (v_u, 2, v_owner, 'Otra página.');
  insert into public.chunks (owner_id, course_id, upload_id, topic_id, chunk_index, page_start, page_end, content)
  values (v_owner, v_c, v_u, v_t, 0, 1, 2, 'Sea 𝑓 continua. El límite existe si los laterales coinciden.');
  perform set_config('test.lu', v_u::text, false);
end $$;

set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a9a', false); end $$;

-- test_highlight: la cita la copia la base, contando 𝑓 como un carácter; repetir no duplica.
do $$
declare h public.highlights; h2 public.highlights; v_item uuid; i public.study_items;
begin
  select * into h from public.create_highlight(current_setting('test.lu')::uuid, 1, 16, 60, 'importante');
  assert h.quote = 'El límite existe si los laterales coinciden.', h.quote;
  select * into h2 from public.create_highlight(current_setting('test.lu')::uuid, 1, 16, 60, 'duda');
  assert h2.id = h.id and h2.kind = 'duda', 'repetir debe cambiar el tipo, no duplicar';
  perform set_config('test.lh', h.id::text, false);

  update public.highlights set note = 'repasar', kind = 'dato' where id = h.id;
  begin
    update public.highlights set quote = 'inventado' where id = h.id;
    raise exception 'dejó cambiar la cita';
  exception when insufficient_privilege then null; end;

  v_item := public.save_highlight_card(h.id, ' ¿Cuándo existe el límite? ', 'Si los laterales coinciden');
  select * into i from public.study_items where id = v_item;
  assert i.source_quote = h.quote and i.source_page = 1 and i.topic_id is not null and i.body ->> 'front' = '¿Cuándo existe el límite?', 'tarjeta mal guardada';
  assert (select card_item_id from public.highlights where id = h.id) = v_item, 'falta el enlace';
  assert exists (select 1 from public.card_schedule where study_item_id = v_item), 'no entra al repaso';
end $$;

-- test_highlight_invalid
do $$
declare r record;
begin
  for r in select * from (values (0, 0, 'dato'), (-1, 5, 'dato'), (0, 9999, 'dato'), (3, 4, 'dato'), (0, 5, 'otro'), (50, 61, 'dato')) v(a, b, k) loop
    begin
      perform public.create_highlight(current_setting('test.lu')::uuid, 1, r.a, r.b, r.k);
      raise exception 'aceptó % % %', r.a, r.b, r.k;
    exception when sqlstate 'EI422' then null; end;
  end loop;
  begin
    perform public.create_highlight(current_setting('test.lu')::uuid, 9, 0, 5, 'dato');
    raise exception 'aceptó una página inexistente';
  exception when sqlstate 'EI404' then null; end;
  begin
    perform public.save_highlight_card(current_setting('test.lh')::uuid, '  ', 'x');
    raise exception 'aceptó un frente vacío';
  exception when sqlstate 'EI422' then null; end;
end $$;

-- test_position
do $$ begin
  perform public.save_reading_position(current_setting('test.lu')::uuid, 1);
  perform public.save_reading_position(current_setting('test.lu')::uuid, 2);
  assert (select page from public.reading_positions where upload_id = current_setting('test.lu')::uuid) = 2, 'página';
  begin
    perform public.save_reading_position(current_setting('test.lu')::uuid, 3);
    raise exception 'aceptó una página de más';
  exception when sqlstate 'EI422' then null; end;
end $$;

-- test_isolation: Hana no ve ni toca lo de Gil.
do $$ begin perform set_config('request.jwt.claim.sub', '9b9b9b9b-9b9b-4b9b-8b9b-9b9b9b9b9b9b', false); end $$;
do $$
declare n integer;
begin
  assert (select count(*) from public.highlights) = 0 and (select count(*) from public.reading_positions) = 0, 've lo ajeno';
  delete from public.highlights; get diagnostics n = row_count; assert n = 0, 'borra lo ajeno';
  begin perform public.create_highlight(current_setting('test.lu')::uuid, 1, 0, 5, 'dato'); raise exception 'subrayó lo ajeno';
  exception when sqlstate 'EI404' then null; end;
  begin perform public.save_highlight_card(current_setting('test.lh')::uuid, 'a', 'b'); raise exception 'usó lo ajeno';
  exception when sqlstate 'EI404' then null; end;
  begin perform public.save_reading_position(current_setting('test.lu')::uuid, 1); raise exception 'movió lo ajeno';
  exception when sqlstate 'EI404' then null; end;
end $$;

-- test_cascade: borrar el archivo borra subrayados y deja la tarjeta sin cita.
reset role;
do $$ begin
  delete from public.uploads where id = current_setting('test.lu')::uuid;
  assert not exists (select 1 from public.highlights where id = current_setting('test.lh')::uuid), 'subrayado huérfano';
  assert exists (select 1 from public.study_items where format = 'subrayado' and source_deleted and source_quote is null), 'tarjeta';
end $$;

-- test_tema_subrayado: los trozos reales no llevan tema; la tarjeta hereda el más frecuente de lo generado
-- con esa página o, si no hay, el que se nombra en ella. Sin pistas, queda sin tema.
reset role;
do $$
declare v_owner uuid := '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a9a'; v_c uuid; v_u uuid; v_a uuid; v_b uuid;
begin
  insert into public.courses (owner_id, name) values (v_owner, 'Análisis') returning id into v_c;
  insert into public.topics (owner_id, course_id, name) values (v_owner, v_c, 'Derivadas') returning id into v_a;
  insert into public.topics (owner_id, course_id, name) values (v_owner, v_c, 'Integrales') returning id into v_b;
  insert into public.uploads (owner_id, course_id, file_name, object_key, bytes, kind, status, pages)
  values (v_owner, v_c, 'analisis.pdf', 'lk2', 10, 'apuntes', 'listo', 3) returning id into v_u;
  insert into public.upload_texts (upload_id, page, owner_id, content) values
    (v_u, 1, v_owner, 'La pendiente de la recta tangente.'), (v_u, 2, v_owner, 'Las integrales miden áreas.'), (v_u, 3, v_owner, 'Texto sin pistas de nada.');
  insert into public.chunks (owner_id, course_id, upload_id, chunk_index, page_start, page_end, content)
  values (v_owner, v_c, v_u, 0, 1, 3, 'La pendiente de la recta tangente. Las integrales miden áreas. Texto sin pistas de nada.');
  insert into public.study_items (owner_id, course_id, topic_id, type, origin, body, source_upload_id, source_page, source_quote)
  values (v_owner, v_c, v_a, 'flashcard', 'inspirado', '{"front":"a","back":"b"}', v_u, 1, 'La pendiente');
  perform set_config('test.tu', v_u::text, false);
end $$;
set role authenticated;
do $$
declare h public.highlights; v_item uuid; t text; p integer; esperado text[] := array['Derivadas', 'Integrales', null];
begin
  perform set_config('request.jwt.claim.sub', '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a9a', false);
  for p in 1..3 loop
    select * into h from public.create_highlight(current_setting('test.tu')::uuid, p, 0, 20, 'importante');
    v_item := public.save_highlight_card(h.id, 'pregunta', 'respuesta');
    select x.name into t from public.study_items i left join public.topics x on x.id = i.topic_id where i.id = v_item;
    assert t is not distinct from esperado[p], format('página %s: %s', p, coalesce(t, 'sin tema'));
  end loop;
end $$;
reset role;
delete from public.courses where owner_id = '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a9a' and name = 'Análisis';
