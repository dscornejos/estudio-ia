-- Pausa, reanudación, cancelación y latido de la generación. Crea sus propias cuentas (Gabi y Hugo).
\set ON_ERROR_STOP 1
insert into auth.users (id, email, raw_user_meta_data) values
  ('77777777-7777-7777-7777-777777777701', 'gabi@example.test', '{"display_name":"Gabi","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}'),
  ('77777777-7777-7777-7777-777777777702', 'hugo@example.test', '{"display_name":"Hugo","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');
do $$
declare v_owner uuid := '77777777-7777-7777-7777-777777777701'; v_course uuid; v_up uuid;
begin
  insert into public.courses (owner_id, name) values (v_owner, 'Biología') returning id into v_course;
  insert into public.uploads (owner_id, course_id, file_name, object_key, bytes, kind, status, pages)
  values (v_owner, v_course, 'bio.pdf', 'kg', 1000, 'apuntes', 'listo', 1) returning id into v_up;
  insert into public.chunks (owner_id, course_id, upload_id, chunk_index, page_start, page_end, content)
  values (v_owner, v_course, v_up, 0, 1, 1, 'La célula es la unidad de la vida.');
  perform set_config('test.gc', v_course::text, false);
end $$;
do $$ begin perform set_config('request.jwt.claims', '{"aal":"aal1"}', false); end $$;
do $$ begin perform set_config('request.jwt.claim.sub', '77777777-7777-7777-7777-777777777701', false); end $$;
update public.jobs set status = 'hecho' where status in ('pendiente', 'en_curso');

set role authenticated;
do $$
declare v_job uuid := public.enqueue_generation(current_setting('test.gc')::uuid, 'flashcards', '{"count": 5}');
begin
  perform set_config('test.gjob', v_job::text, false);
end $$;
reset role;

-- El ciclo de archivos no toma generaciones; el general sí.
set role service_role;
do $$ begin
  assert (select count(*) from public.claim_ingest_job()) = 0, 'claim_ingest_job tomó una generación';
  assert (select id from public.claim_job()) = current_setting('test.gjob')::uuid, 'claim_job no tomó la generación';
  assert (select count(*) from public.claim_job()) = 0, 'se tomó dos veces';
end $$;
reset role;

-- Sin latido por 6 min se retoma; con latido reciente, no.
update public.jobs set locked_at = now() - interval '4 minutes' where id = current_setting('test.gjob')::uuid;
do $$ begin assert (select count(*) from public.claim_job()) = 0, 'retomó un trabajo vivo'; end $$;
update public.jobs set locked_at = now() - interval '6 minutes' where id = current_setting('test.gjob')::uuid;
do $$ begin assert (select count(*) from public.claim_job()) = 1, 'no retomó un trabajo caído'; end $$;

-- En pausa hasta mañana: no se toma hasta que la persona lo reintenta.
update public.jobs set status = 'pendiente', last_error_code = 'llm_quota_day', run_after = now() + interval '1 day'
where id = current_setting('test.gjob')::uuid;
do $$ begin assert (select count(*) from public.claim_job()) = 0, 'tomó un trabajo en pausa'; end $$;

-- Otra cuenta no puede reintentar ni cancelar.
set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '77777777-7777-7777-7777-777777777702', false); end $$;
do $$ begin
  begin perform public.resume_generation(current_setting('test.gjob')::uuid); raise exception 'reanudó uno ajeno';
  exception when sqlstate 'EI404' then null; end;
  begin perform public.cancel_generation(current_setting('test.gjob')::uuid); raise exception 'canceló uno ajeno';
  exception when sqlstate 'EI404' then null; end;
  begin perform public.claim_ingest_job(); raise exception 'una cuenta pudo tomar trabajos';
  exception when insufficient_privilege then null; end;
end $$;

do $$ begin perform set_config('request.jwt.claim.sub', '77777777-7777-7777-7777-777777777701', false); end $$;
do $$ begin perform public.resume_generation(current_setting('test.gjob')::uuid); end $$;
reset role;
do $$ begin assert (select count(*) from public.claim_job()) = 1, 'reintentar no lo puso en marcha'; end $$;

-- Cancelar libera el lugar para pedir otra generación distinta.
set role authenticated;
do $$ begin
  perform public.cancel_generation(current_setting('test.gjob')::uuid);
  assert (select status || ':' || last_error_code from public.jobs where id = current_setting('test.gjob')::uuid) = 'error:cancelado', 'no quedó cancelado';
  begin perform public.cancel_generation(current_setting('test.gjob')::uuid); raise exception 'canceló dos veces';
  exception when sqlstate 'EI404' then null; end;
  perform public.enqueue_generation(current_setting('test.gc')::uuid, 'flashcards', '{"count": 9}');
end $$;
reset role;
