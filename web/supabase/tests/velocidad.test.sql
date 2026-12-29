-- Lecturas agrupadas (20261229150000): mismos números que la consulta larga, sin ver lo ajeno, y toda
-- política de public evaluando la sesión una sola vez por consulta.
\set ON_ERROR_STOP 1
reset role;

do $$ declare v text; begin
  select string_agg(tablename || '.' || policyname, ', ') into v from pg_policies
  where schemaname = 'public'
    and regexp_replace(coalesce(qual, '') || coalesce(with_check, ''), 'select auth\.uid\(\)', '', 'gi') ~ 'auth\.uid\(\)';
  assert v is null, 'escribe (select auth.uid()) en: ' || v;
end $$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('bbbbbbbb-1111-4111-8111-111111111111', 'vera@example.test',
   '{"display_name":"Vera","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}'),
  ('bbbbbbbb-2222-4222-8222-222222222222', 'zoe@example.test',
   '{"display_name":"Zoe","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');
do $$
declare v_o uuid := 'bbbbbbbb-1111-4111-8111-111111111111'; v_c uuid; v_i uuid; k integer;
begin
  insert into public.courses (owner_id, name) values (v_o, 'Vacío');
  insert into public.courses (owner_id, name) values (v_o, 'Lleno') returning id into v_c;
  perform set_config('v.c', v_c::text, false);
  insert into public.uploads (owner_id, course_id, file_name, object_key, bytes, kind, status, text_chars) values
    (v_o, v_c, 'a.pdf', 'k-vel-1', 10, 'apuntes', 'listo', 900), (v_o, v_c, 'b.pdf', 'k-vel-2', 10, 'apuntes', 'procesando', 0),
    (v_o, v_c, 'foto-sin-leer.pdf', 'k-vel-3', 10, 'apuntes', 'listo', 0);
  for k in 1..3 loop
    insert into public.study_items (owner_id, course_id, type, origin, body)
    values (v_o, v_c, 'flashcard', 'propio', '{"front":"q","back":"a"}') returning id into v_i;
    -- Dos repasos el mismo día de Lima cuentan como una tarjeta; la 1 queda para más adelante.
    insert into public.reviews (owner_id, study_item_id, grade, ease, interval_days, reps, due_at, reviewed_at)
    select v_o, v_i, 3, 2.5, 1, 1, case when k = 1 then now() + interval '3 days' else now() - interval '1 day' end,
           date_trunc('day', now() at time zone 'America/Lima') at time zone 'America/Lima' - interval '1 day' + make_interval(hours => h)
    from unnest(array[1, 23]) h where k < 3;
  end loop;
end $$;

set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', 'bbbbbbbb-1111-4111-8111-111111111111', false); end $$;
do $$
declare r record; e jsonb;
begin
  assert (select count(*) from public.course_counts()) = 2, 'faltan cursos';
  select * into r from public.course_counts() where course_id = current_setting('v.c')::uuid;
  assert r.cards = 3 and r.reviews + r.fresh = 2 and r.materials = 1, format('conteos: %s', r);
  select * into r from public.course_counts() where course_id <> current_setting('v.c')::uuid;
  assert r.cards = 0 and r.reviews = 0 and r.fresh = 0 and r.materials = 0, 'el curso vacío no da cero';
  select * into r from public.review_days();
  assert r.day = (now() at time zone 'America/Lima')::date - 1 and r.cards = 2, format('días: %s', r);
  e := public.learner_recent();
  assert jsonb_array_length(e) = (select count(*) from public.learner_events) and jsonb_array_length(e) = 4, 'eventos';
  assert e -> 0 ->> 0 = current_setting('v.c') and e -> 0 ->> 2 = 'repaso' and (e -> 0 ->> 4)::timestamptz >= (e -> 1 ->> 4)::timestamptz, 'forma u orden';
  assert public.learner_recent(current_setting('v.c')::uuid) = e, 'pedir la materia duplicó respuestas';
end $$;
do $$ begin
  perform set_config('request.jwt.claim.sub', 'bbbbbbbb-2222-4222-8222-222222222222', false);
  assert not exists (select 1 from public.course_counts()) and not exists (select 1 from public.review_days())
     and public.learner_recent(current_setting('v.c')::uuid) = '[]', 've lo ajeno';
end $$;
reset role;
delete from auth.users where id in ('bbbbbbbb-1111-4111-8111-111111111111', 'bbbbbbbb-2222-4222-8222-222222222222');
