-- Respuestas guardadas después (20261229160000): sin duplicar, con su hora, en orden y sin tocar lo ajeno.
\set ON_ERROR_STOP 1
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('cccccccc-1111-4111-8111-111111111111', 'iris@example.test',
   '{"display_name":"Iris","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}'),
  ('cccccccc-2222-4222-8222-222222222222', 'leon@example.test',
   '{"display_name":"Leon","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');
do $$
declare v_o uuid := 'cccccccc-1111-4111-8111-111111111111'; v_c uuid; k integer; v_i uuid;
begin
  insert into public.courses (owner_id, name) values (v_o, 'Anatomía') returning id into v_c;
  perform set_config('s.c', v_c::text, false);
  for k in 1..5 loop
    insert into public.study_items (owner_id, course_id, type, origin, body, created_at)
    values (v_o, v_c, 'flashcard', 'propio', jsonb_build_object('front', 'q' || k, 'back', 'a'), now() - interval '30 days') returning id into v_i;
    perform set_config('s.f' || k, v_i::text, false);
  end loop;
  update public.study_items set blocked = true where id = current_setting('s.f5')::uuid;
end $$;

set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', 'cccccccc-1111-4111-8111-111111111111', false); end $$;
do $$
declare r jsonb; v public.reviews; a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); n bigint;
begin
  -- Llegan desordenadas: se aplican de la más antigua (hace 2 días) a la más nueva (hace 1 hora).
  r := public.record_reviews(jsonb_build_array(
    jsonb_build_object('id', b, 'card_id', current_setting('s.f1'), 'grade', 3, 'age_s', 3600),
    jsonb_build_object('id', a, 'card_id', current_setting('s.f1'), 'grade', 3, 'age_s', 172800),
    jsonb_build_object('id', c, 'card_id', current_setting('s.f5'), 'grade', 3, 'age_s', 10)));
  assert jsonb_array_length(r) = 3 and r -> 0 ->> 'id' = a::text and (r -> 0 ->> 'interval_days')::int = 1 and (r -> 1 ->> 'interval_days')::int = 3, format('orden: %s', r);
  assert r -> 2 ->> 'status' = 'descartada', 'la oculta no se descartó';
  select * into v from public.reviews where client_id = a;
  assert abs(extract(epoch from now() - v.reviewed_at) - 172800) < 5 and v.due_at = v.reviewed_at + interval '1 day', 'no usó la hora real';

  -- Reenviar no duplica y devuelve lo mismo.
  select count(*) into n from public.reviews;
  r := public.record_reviews(jsonb_build_array(jsonb_build_object('id', a, 'card_id', current_setting('s.f1'), 'grade', 1, 'age_s', 5)));
  assert (select count(*) from public.reviews) = n and r -> 0 ->> 'status' = 'guardada', 'duplicó';

  -- Repasada hoy en otro dispositivo: lo de ayer entra al historial y no cambia la fecha vigente.
  v := public.record_review(current_setting('s.f2')::uuid, 4);
  r := public.record_reviews(jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'card_id', current_setting('s.f2'), 'grade', 1, 'age_s', 86400)));
  assert (select count(*) from public.reviews where study_item_id = current_setting('s.f2')::uuid) = 2, 'se perdió la antigua';
  assert (select due_at from public.card_schedule where study_item_id = current_setting('s.f2')::uuid) = v.due_at, 'la antigua pisó a la nueva';

  -- Ni en el futuro ni antes de crear la tarjeta.
  v := public.record_review(current_setting('s.f3')::uuid, 3, gen_random_uuid(), now() + interval '9 days');
  assert v.reviewed_at = now(), 'aceptó el futuro';
  v := public.record_review(current_setting('s.f4')::uuid, 3, gen_random_uuid(), now() - interval '900 days');
  assert v.reviewed_at = (select created_at from public.study_items where id = current_setting('s.f4')::uuid), 'aceptó antes de crearla';

  begin perform public.record_reviews('[]'); raise exception 'aceptó lista vacía'; exception when sqlstate 'EI422' then null; end;
  begin perform public.record_reviews(jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'card_id', current_setting('s.f1'), 'grade', 9))); raise exception 'aceptó nota 9';
  exception when sqlstate 'EI422' then null; end;

  -- Lo que baja al dispositivo: solo lo que vence en 7 días y no está oculto.
  r := public.offline_cards();
  assert jsonb_array_length(r) = 1 and r -> 0 ->> 'name' = 'Anatomía', format('mazos: %s', r);
  assert not (r::text like '%"q5"%'), 'bajó una oculta';
end $$;

-- Con el cupo lleno de repasos futuros, lo que toca hoy (aunque sea nuevo) entra primero.
reset role;
do $$
declare
  v_owner uuid := 'cccccccc-1111-4111-8111-111111111111';
  v_course uuid;
  v_new uuid;
  r jsonb;
begin
  select course_id into v_course from public.study_items where id = current_setting('s.f1')::uuid;
  with i as (
    insert into public.study_items (owner_id, course_id, type, origin, body)
    select v_owner, v_course, 'flashcard', 'propio', jsonb_build_object('front', 'relleno ' || g, 'back', 'x') from generate_series(1, 210) g
    returning id
  )
  insert into public.reviews (owner_id, study_item_id, grade, reviewed_at, due_at, interval_days, ease, reps)
  select v_owner, id, 3, now() - interval '1 day', now() + interval '2 days', 3, 2.5, 1 from i;
  insert into public.study_items (owner_id, course_id, type, origin, body) values (v_owner, v_course, 'flashcard', 'propio', '{"front":"nueva de hoy","back":"x"}') returning id into v_new;
  perform set_config('request.jwt.claim.sub', v_owner::text, false);
  set local role authenticated;
  r := public.offline_cards();
  assert jsonb_array_length(r -> 0 -> 'cards') = 200, 'el tope es 200 por curso';
  assert r::text like '%"' || v_new || '"%', 'lo que toca hoy quedó fuera por repasos futuros';
end $$;
set role authenticated;

-- Otra cuenta no puede escribir sobre estas tarjetas ni ve nada; el mismo identificador no choca entre cuentas.
do $$
declare r jsonb;
begin
  perform set_config('request.jwt.claim.sub', 'cccccccc-2222-4222-8222-222222222222', false);
  r := public.record_reviews(jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'card_id', current_setting('s.f1'), 'grade', 3)));
  assert r -> 0 ->> 'status' = 'descartada', 'repasó una tarjeta ajena';
  assert public.offline_cards() = '[]', 'bajó tarjetas ajenas';
end $$;
reset role;
delete from auth.users where id in ('cccccccc-1111-4111-8111-111111111111', 'cccccccc-2222-4222-8222-222222222222');
