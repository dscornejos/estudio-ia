-- Tests del perfil de aprendizaje (20261229020000): intervalo personal, tope por examen, anotaciones,
-- correcciones por tema, borrado y aislamiento. Usa cuentas propias y las borra al final.
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-1111-4111-8111-111111111111', 'olga@example.test',
   '{"display_name":"Olga","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}'),
  ('aaaaaaaa-2222-4222-8222-222222222222', 'raul@example.test',
   '{"display_name":"Raul","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');

-- Dos temas con 20 tarjetas cada una: en «Olvida» falla la mitad a los 10 días; en «Recuerda» acierta todo.
do $$
declare v_o uuid := 'aaaaaaaa-1111-4111-8111-111111111111'; v_c uuid; v_u uuid; v_t uuid; v_t2 uuid; v_i uuid; k integer;
begin
  insert into public.courses (owner_id, name) values (v_o, 'Farmacología') returning id into v_c;
  insert into public.uploads (owner_id, course_id, file_name, object_key, bytes, kind, status, pages)
  values (v_o, v_c, 'f.pdf', 'k-aprendizaje', 10, 'apuntes', 'listo', 1) returning id into v_u;
  insert into public.topics (owner_id, course_id, name) values (v_o, v_c, 'Olvida') returning id into v_t;
  insert into public.topics (owner_id, course_id, name) values (v_o, v_c, 'Recuerda') returning id into v_t2;
  perform set_config('a.c', v_c::text, false); perform set_config('a.t', v_t::text, false); perform set_config('a.t2', v_t2::text, false);
  for k in 1..40 loop
    insert into public.study_items (owner_id, course_id, topic_id, type, origin, body, source_upload_id, source_page, source_quote)
    values (v_o, v_c, case when k <= 20 then v_t else v_t2 end, 'flashcard', 'inspirado', '{"front":"q","back":"a"}', v_u, 1, 'cita literal del material') returning id into v_i;
    perform set_config('a.f' || k, v_i::text, false);
    insert into public.reviews (owner_id, study_item_id, grade, ease, interval_days, reps, due_at, reviewed_at, base_days) values
      (v_o, v_i, 3, 2.5, 10, 3, now() - interval '11 days', now() - interval '21 days', 10),
      (v_o, v_i, case when k <= 20 and k % 2 = 0 then 1 else 3 end, 2.5, 10, 3, now() - interval '1 day', now() - interval '11 days', 10);
  end loop;
  insert into public.study_items (owner_id, course_id, topic_id, type, origin, body, source_upload_id, source_page, source_quote)
  values (v_o, v_c, v_t, 'mcq', 'inspirado', '{"front":"q","back":"sí","options":["sí","no"],"difficulty":2}', v_u, 1, 'cita literal del material') returning id into v_i;
  perform set_config('a.q', v_i::text, false);
end $$;

set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', 'aaaaaaaa-1111-4111-8111-111111111111', false); end $$;

do $$
declare c record; t record; t2 record; r public.reviews; r2 public.reviews;
begin
  select * into c from public.learner_memory(current_setting('a.c')::uuid) where topic_id is null;
  select * into t from public.learner_memory(current_setting('a.c')::uuid) where topic_id = current_setting('a.t')::uuid;
  select * into t2 from public.learner_memory(current_setting('a.c')::uuid) where topic_id = current_setting('a.t2')::uuid;
  assert c.reviews = 40 and c.recalled = 30, 'cuenta mal los repasos';
  assert t.reviews = 20 and t.recalled = 10, 'cuenta mal los del tema';
  assert t.factor < 0.7 and t2.factor > t.factor and c.factor between t.factor and t2.factor,
    format('ajustes raros: materia %s, olvida %s, recuerda %s', c.factor, t.factor, t2.factor);

  -- Misma tarjeta (base 10, facilidad 2,5): el tema que se olvida vuelve antes. base_days no se ajusta.
  r := public.record_review(current_setting('a.f1')::uuid, 3);
  assert r.base_days = 25 and r.interval_days = round(25 * r.factor) and r.reason = 'olvido', format('intervalo no ajustado: %s', r);
  r2 := public.record_review(current_setting('a.f21')::uuid, 3);
  assert r2.interval_days > r.interval_days, 'los dos temas quedaron igual';
end $$;

-- Apagar el ajuste devuelve el intervalo normal; con examen, la tarjeta vuelve antes de esa fecha.
do $$
declare r public.reviews;
begin
  insert into public.learner_settings (adapt_intervals) values (false);
  r := public.record_review(current_setting('a.f3')::uuid, 3);
  assert r.interval_days = 25 and r.reason = 'normal' and r.factor = 1, 'ajustó estando apagado';
  update public.courses set exam_date = (now() at time zone 'America/Lima')::date + 9 where id = current_setting('a.c')::uuid;
  r := public.record_review(current_setting('a.f5')::uuid, 3);
  assert r.interval_days = 25, 'aplicó el examen estando apagado';
  update public.learner_settings set adapt_intervals = true;
  r := public.record_review(current_setting('a.f7')::uuid, 3);
  assert r.interval_days between 2 and 8 and r.reason = 'examen' and r.base_days = 25, format('no respetó el examen: %s', r);
  -- Repasarla otra vez enseguida no infla el intervalo que tendrá después del examen.
  r := public.record_review(current_setting('a.f7')::uuid, 3);
  r := public.record_review(current_setting('a.f7')::uuid, 4);
  assert r.base_days = 25 and r.ease = 2.5, format('el examen infló la base: %s', r);
  -- Lo programado antes de poner la fecha también se adelanta, y sin examen vuelve a su día.
  assert (select due_at < now() + interval '9 days' from public.card_schedule where study_item_id = current_setting('a.f3')::uuid), 'no adelantó lo ya programado';
  assert (select max(due_at) < now() + interval '9 days' from public.card_schedule where course_id = current_setting('a.c')::uuid), 'algo quedó después del examen';
  update public.courses set exam_date = null where id = current_setting('a.c')::uuid;
  assert (select due_at > now() + interval '24 days' from public.card_schedule where study_item_id = current_setting('a.f3')::uuid), 'no volvió a su fecha';
end $$;

-- Seguridad y motivo del fallo.
do $$
declare a public.practice_answers;
begin
  a := public.record_practice(current_setting('a.q')::uuid, 'no');
  a := public.annotate_practice(a.id, 'seguro');
  a := public.annotate_practice(a.id, null, 'confundi');
  assert a.confidence = 'seguro' and a.cause = 'confundi', 'no guardó la anotación';
  begin perform public.annotate_practice(a.id, 'quizá'); raise exception 'aceptó una seguridad inventada';
  exception when sqlstate 'EI422' then null; end;
  a := public.record_practice(current_setting('a.q')::uuid, 'sí');
  begin perform public.annotate_practice(a.id, null, 'confundi'); raise exception 'puso motivo a un acierto';
  exception when sqlstate 'EI422' then null; end;
  assert (select count(*) from public.learner_events where kind = 'practica' and difficulty = 2) = 2, 'faltan eventos';
  assert (select count(*) from public.learner_events where kind = 'nueva') = 40, 'primera vez mal contada';
end $$;

-- «Ya lo domino» anula el acercamiento de las fechas; «me cuesta» lo deja.
insert into public.learner_topics (topic_id, belief) values (current_setting('a.t')::uuid, 'dominado');
reset role;
do $$ declare o uuid := 'aaaaaaaa-1111-4111-8111-111111111111'; c uuid := current_setting('a.c')::uuid; t uuid := current_setting('a.t')::uuid; begin
  assert public.personal_factor(o, c, t) = 1, 'siguió acercando un tema dominado';
  update public.learner_topics set belief = 'flojo' where topic_id = t;
  assert public.personal_factor(o, c, t) < 0.7, 'dejó de acercar un tema flojo';
  delete from public.learner_topics where topic_id = t;
end $$;
set role authenticated;

-- Corregir un tema manda sobre lo medido; empezar de cero deja de contar lo anterior.
do $$
declare v_s record;
begin
  insert into public.learner_topics (topic_id, belief) values (current_setting('a.t2')::uuid, 'flojo');
  select * into v_s from public.topic_strength where topic_id = current_setting('a.t2')::uuid;
  assert v_s.strength = 0.3 and v_s.measured > 0.8, 'la corrección no manda';
  update public.learner_topics set belief = null, since = now() where topic_id = current_setting('a.t2')::uuid;
  assert not exists (select 1 from public.topic_strength where topic_id = current_setting('a.t2')::uuid), 'siguió contando el tema borrado';
  assert not exists (select 1 from public.learner_memory(current_setting('a.c')::uuid) where topic_id = current_setting('a.t2')::uuid), 'la memoria siguió contando';
end $$;

-- Raúl no ve ni toca nada de Olga.
do $$ begin perform set_config('request.jwt.claim.sub', 'aaaaaaaa-2222-4222-8222-222222222222', false); end $$;
do $$ begin
  assert not exists (select 1 from public.learner_events), 've eventos ajenos';
  assert not exists (select 1 from public.learner_settings), 've ajustes ajenos';
  assert not exists (select 1 from public.learner_topics), 've correcciones ajenas';
  assert not exists (select 1 from public.learner_memory(current_setting('a.c')::uuid)), 've memoria ajena';
  begin insert into public.learner_topics (topic_id, belief) values (current_setting('a.t')::uuid, 'flojo'); raise exception 'corrigió un tema ajeno';
  exception when insufficient_privilege then null; end;
  begin perform public.annotate_practice((select 1::bigint), 'seguro'); raise exception 'anotó una respuesta ajena';
  exception when sqlstate 'EI404' then null; end;
  begin perform public.learner_memory_of('aaaaaaaa-1111-4111-8111-111111111111', current_setting('a.c')::uuid); raise exception 'usó la función interna';
  exception when insufficient_privilege then null; end;
end $$;

-- Olvidar todo: el perfil queda vacío, el calendario no.
do $$ begin perform set_config('request.jwt.claim.sub', 'aaaaaaaa-1111-4111-8111-111111111111', false); end $$;
do $$
declare v_due integer;
begin
  select count(*) into v_due from public.card_schedule where reps > 0;
  perform public.forget_learner();
  assert not exists (select 1 from public.learner_events), 'quedaron eventos';
  assert not exists (select 1 from public.topic_strength), 'quedó fuerza por tema';
  assert not exists (select 1 from public.learner_topics), 'quedaron correcciones';
  assert not exists (select 1 from public.practice_answers where cause is not null or confidence is not null), 'quedaron anotaciones';
  assert (select count(*) from public.card_schedule where reps > 0) = v_due, 'cambió el calendario';
end $$;
reset role;
do $$ begin
  assert not has_function_privilege('anon', 'public.annotate_practice(bigint, text, text)', 'execute'), 'anon puede anotar';
  assert not has_function_privilege('anon', 'public.forget_learner()', 'execute'), 'anon puede borrar';
  assert not has_function_privilege('authenticated', 'public.personal_factor(uuid, uuid, uuid)', 'execute'), 'personal_factor expuesta';
end $$;
delete from auth.users where id in ('aaaaaaaa-1111-4111-8111-111111111111', 'aaaaaaaa-2222-4222-8222-222222222222');
