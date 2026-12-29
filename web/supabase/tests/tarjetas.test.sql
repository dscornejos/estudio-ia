-- Tarjetas a mano e importadas. Usa a Dani (5555…, de study.test.sql) con una materia propia.
\set ON_ERROR_STOP 1

set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false); end $$;
do $$ begin perform set_config('request.jwt.claims', '{"aal":"aal1"}', false); end $$;
insert into public.courses (name) values ('Tarjetas');
select set_config('test.cd', id::text, false) from public.courses where name = 'Tarjetas' \g /dev/null

-- test_create_search_edit: crear sin cita, no duplicar, buscar sin tildes, editar y etiquetar.
do $$
declare v_course uuid := current_setting('test.cd')::uuid; r record; v_id uuid; v_batch jsonb;
begin
  v_batch := '[{"front":"  ¿Qué es la diástole? ","back":"Relajación","tags":["Cardio","Cardio","  Ciclo   cardíaco "]},
               {"front":"¿Qué es la diástole?","back":"Relajación"},
               {"front":"100%_literal","back":"x"}]';
  select * into r from public.create_cards(v_course, 'importado', v_batch);
  assert r.created = 2 and r.skipped = 1, 'crea 2 y salta el repetido';
  select * into r from public.create_cards(v_course, 'importado', v_batch);
  assert r.created = 0 and r.skipped = 3, 'reintentar no duplica';

  select * into r from public.search_cards(v_course, 'DIASTOLE');
  assert r.total = 1 and r.front = '¿Qué es la diástole?' and r.tags = array['Cardio', 'Ciclo cardíaco'] and not r.edited, 'busca sin tildes';
  v_id := r.id;
  assert (select count(*) from public.search_cards(v_course, '%_')) = 1, 'los comodines se buscan literales';
  assert (select count(*) from public.search_cards(v_course, null, null, false, 'Cardio')) = 1, 'filtra por etiqueta';
  assert (select count(*) from public.card_tags(v_course)) = 2, 'etiquetas';
  assert exists (select 1 from public.card_schedule where study_item_id = v_id), 'entra al repaso';
  perform public.record_review(v_id, 3);

  perform public.update_card(v_id, '¿Qué es la diástole?', 'Fase de llenado', null, '["Cardio"]');
  select * into r from public.search_cards(v_course, 'llenado');
  assert r.edited and r.tags = array['Cardio'], 'queda marcada como editada';
  assert (select count(*) from public.reviews where study_item_id = v_id) = 1, 'conserva el calendario';

  assert public.bulk_cards(v_course, array[v_id], 'etiquetar', null, 'Examen') = 1;
  assert public.bulk_cards(v_course, array[v_id], 'ocultar') = 1;
  assert (select count(*) from public.search_cards(v_course, 'llenado')) = 0, 'oculta no sale';
  assert (select tags from public.search_cards(v_course, 'llenado', null, false, null, true)) = array['Cardio', 'Examen'];
  assert public.bulk_cards(v_course, array[v_id], 'borrar') = 1;
  assert (select count(*) from public.reviews where study_item_id = v_id) = 0, 'borrar arrastra los repasos';
end $$;

-- test_validation: vacíos, demasiado largos, orígenes reservados a la IA y lotes grandes.
do $$
declare v_course uuid := current_setting('test.cd')::uuid; bad jsonb;
begin
  foreach bad in array array[
    '[{"front":" ","back":"x"}]'::jsonb, '[{"front":"x"}]', '[]', '{}', '[1]',
    jsonb_build_array(jsonb_build_object('front', repeat('a', 2001), 'back', 'x')),
    (select jsonb_agg(jsonb_build_object('front', g::text, 'back', 'x')) from generate_series(1, 201) g),
    '[{"front":"x","back":"y","topic_id":"00000000-0000-0000-0000-000000000000"}]']
  loop
    begin
      perform public.create_cards(v_course, 'propio', bad);
      raise exception 'aceptó %', left(bad::text, 60);
    exception when sqlstate 'EI422' then null;
    end;
  end loop;
  begin
    perform public.create_cards(v_course, 'extraido', '[{"front":"x","back":"y"}]');
    raise exception 'aceptó un origen de la IA';
  exception when sqlstate 'EI422' then null;
  end;
  begin
    insert into public.study_items (owner_id, course_id, type, origin, body) values (auth.uid(), v_course, 'flashcard', 'propio', '{}');
    raise exception 'insertó directo';
  exception when insufficient_privilege then null;
  end;
end $$;

-- test_isolation: otra cuenta no crea, edita, borra ni busca.
select public.create_cards(current_setting('test.cd')::uuid, 'propio', '[{"front":"privada","back":"solo de Dani"}]') \g /dev/null
select set_config('test.card', id::text, false) from public.search_cards(current_setting('test.cd')::uuid, 'privada') \g /dev/null
do $$ begin perform set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false); end $$;
do $$
declare v_course uuid := current_setting('test.cd')::uuid; v_card uuid := current_setting('test.card')::uuid;
begin
  assert (select count(*) from public.search_cards(v_course)) = 0, 'no ve tarjetas ajenas';
  assert (select count(*) from public.card_tags(v_course)) = 0;
  begin perform public.create_cards(v_course, 'propio', '[{"front":"x","back":"y"}]'); raise exception 'creó en materia ajena';
  exception when sqlstate 'EI404' then null; end;
  begin perform public.update_card(v_card, 'x', 'y', null, '[]'); raise exception 'editó una ajena';
  exception when sqlstate 'EI404' then null; end;
  begin perform public.bulk_cards(v_course, array[v_card], 'borrar'); raise exception 'borró una ajena';
  exception when sqlstate 'EI404' then null; end;
end $$;

reset role;
do $$ begin
  assert exists (select 1 from public.study_items where id = current_setting('test.card')::uuid), 'sigue ahí';
  assert not has_function_privilege('anon', 'public.create_cards(uuid, text, jsonb)', 'execute');
  assert not has_function_privilege('authenticated', 'public.clean_tags(jsonb)', 'execute');
end $$;
