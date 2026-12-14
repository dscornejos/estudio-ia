-- Tests de FU-02 (cuentas). Se ejecutan con supabase/tests/run.sh.
-- Cada bloque DO falla con un mensaje claro si una aserción no se cumple.
\set ON_ERROR_STOP 1

-- Datos: dos estudiantes y un operador.
insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'ana@example.test',
   '{"display_name":"Ana","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}'),
  ('22222222-2222-2222-2222-222222222222', 'beto@example.test',
   '{"display_name":"Beto","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12","product_emails":true}'),
  ('33333333-3333-3333-3333-333333333333', 'ope@example.test',
   '{"display_name":"Ope","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');
update public.profiles set role = 'operador' where id = '33333333-3333-3333-3333-333333333333';

-- test_signup_creates_profile_consents_audit (REQ-001, REQ-003, REQ-048)
do $$ begin
  assert (select count(*) from public.profiles where id = '11111111-1111-1111-1111-111111111111') = 1, 'falta el perfil';
  assert (select count(*) from public.consents where owner_id = '11111111-1111-1111-1111-111111111111') = 3, 'faltan consentimientos';
  assert (select granted from public.consents where owner_id = '11111111-1111-1111-1111-111111111111' and purpose = 'product_emails') = false,
    'el consentimiento opcional debe empezar desmarcado';
  assert (select granted from public.consents where owner_id = '22222222-2222-2222-2222-222222222222' and purpose = 'product_emails') = true,
    'el consentimiento opcional marcado no se guardó';
  assert (select doc_version from public.consents where owner_id = '11111111-1111-1111-1111-111111111111' and purpose = 'terms') = '2026-12',
    'falta la versión de términos';
  assert (select count(*) from public.audit_log where owner_id = '11111111-1111-1111-1111-111111111111' and action = 'signup') = 1,
    'falta la auditoría del alta';
end $$;

-- test_underage_leaves_no_trace (REQ-002)
do $$ begin
  begin
    insert into auth.users (email, raw_user_meta_data) values ('menor@example.test',
      '{"display_name":"Menor","age_confirmed_16":false,"terms_version":"2026-12","privacy_version":"2026-12"}');
    raise exception 'debió rechazar el alta de un menor';
  exception when check_violation then null;
  end;
  begin
    insert into auth.users (email, raw_user_meta_data) values ('sinedad@example.test', '{"terms_version":"2026-12","privacy_version":"2026-12"}');
    raise exception 'debió rechazar el alta sin declaración de edad';
  exception when check_violation then null;
  end;
  assert (select count(*) from auth.users where email in ('menor@example.test', 'sinedad@example.test')) = 0, 'quedó el correo del menor';
  assert (select count(*) from public.profiles) = 3, 'quedó un perfil de más';
end $$;

-- test_signup_requires_terms_and_privacy (REQ-003)
do $$ begin
  begin
    insert into auth.users (email, raw_user_meta_data) values ('sinterminos@example.test', '{"age_confirmed_16":true}');
    raise exception 'debió rechazar el alta sin aceptar términos y privacidad';
  exception when check_violation then null;
  end;
end $$;

-- Sesión de Ana (estudiante).
set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false); end $$;
do $$ begin perform set_config('request.jwt.claims', '{"aal":"aal1"}', false); end $$;

-- test_rls_other_owner_404 (REQ-006): lo ajeno no existe para ella.
do $$ begin
  assert (select count(*) from public.profiles) = 1, 'Ana ve perfiles ajenos';
  assert (select count(*) from public.consents where owner_id <> auth.uid()) = 0, 'Ana ve consentimientos ajenos';
  assert (select count(*) from public.current_consents where owner_id <> auth.uid()) = 0, 'la vista expone consentimientos ajenos';
  update public.profiles set display_name = 'Hackeado' where id = '22222222-2222-2222-2222-222222222222';
  assert not found, 'Ana modificó un perfil ajeno';
end $$;

-- test_profile_editable_but_role_not (REQ-043, REQ-006)
do $$ begin
  update public.profiles set display_name = 'Ana María' where id = auth.uid();
  assert (select display_name from public.profiles where id = auth.uid()) = 'Ana María', 'no pudo editar su nombre';
  begin
    update public.profiles set role = 'operador' where id = auth.uid();
    raise exception 'se pudo cambiar el rol';
  exception when insufficient_privilege then null;
  end;
end $$;

-- test_withdraw_optional_consent_only (REQ-043)
do $$ begin
  insert into public.consents (owner_id, purpose, doc_version, granted) values (auth.uid(), 'product_emails', '2026-12', true);
  assert (select granted from public.current_consents where owner_id = auth.uid() and purpose = 'product_emails'), 'no tomó el consentimiento nuevo';
  begin
    insert into public.consents (owner_id, purpose, doc_version, granted) values (auth.uid(), 'terms', '2026-12', false);
    raise exception 'se pudo retirar un consentimiento necesario';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.consents (owner_id, purpose, doc_version, granted)
      values ('22222222-2222-2222-2222-222222222222', 'product_emails', '2026-12', false);
    raise exception 'se pudo escribir un consentimiento ajeno';
  exception when insufficient_privilege then null;
  end;
end $$;

-- test_audit_events (REQ-048): solo por la función, nunca directo.
do $$ begin
  perform public.audit('login');
  begin
    perform count(*) from public.audit_log;
    raise exception 'un estudiante pudo leer audit_log';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.audit_log (actor_id, owner_id, action) values (auth.uid(), auth.uid(), 'login');
    raise exception 'un estudiante pudo escribir audit_log directo';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.audit('operator_access');
    raise exception 'un estudiante pudo registrar un acceso de operador';
  exception when insufficient_privilege then null;
  end;
end $$;

-- test_grant_scoped_and_revocable (REQ-007)
do $$ declare g uuid; c uuid; u uuid; begin
  -- La concesión apunta a un archivo propio (tabla de FU-03).
  insert into public.courses (name) values ('Concesiones') returning id into c;
  u := public.create_upload(c, 'apuntes.pdf', 10, 'apuntes', false);
  insert into public.support_grants (upload_id, reason) values (u, 'No se extrae el texto') returning id into g;
  update public.support_grants set revoked_at = now() where id = g;
  assert (select revoked_at is not null from public.support_grants where id = g), 'no se pudo revocar';
  begin
    update public.support_grants set expires_at = now() + interval '30 days' where id = g;
    raise exception 'se pudo alargar una concesión';
  exception when insufficient_privilege then null;
  end;
end $$;

-- test_login_rate_limited (REQ-005)
do $$ declare
  pair text := repeat('a', 64);
  ip   text := repeat('b', 64);
begin
  assert public.login_retry_after(pair, ip) = 0, 'bloqueó sin intentos fallidos';
  for i in 1..5 loop perform public.login_failed(pair, ip); end loop;
  assert public.login_retry_after(pair, ip) > 0, 'no bloqueó tras 5 fallos';
  assert public.login_retry_after(repeat('c', 64), repeat('d', 64)) = 0, 'bloqueó otro par';
  begin
    perform count(*) from public.login_attempts;
    raise exception 'se pudo leer login_attempts';
  exception when insufficient_privilege then null;
  end;
end $$;

-- test_global_rate_limit (REQ-005): 50 fallos desde una IP bloquean cualquier cuenta.
do $$ declare ip text := repeat('e', 64); begin
  for i in 1..50 loop perform public.login_failed(md5(i::text) || md5((i + 1000)::text), ip); end loop;
  assert public.login_retry_after(repeat('f', 64), ip) > 0, 'no hay límite global por IP';
end $$;

-- Sesión del operador sin y con segundo factor.
do $$ begin perform set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false); end $$;
-- test_operator_requires_mfa (REQ-007)
do $$ begin
  assert public.is_operator() = false, 'operador sin segundo factor reconocido';
  perform set_config('request.jwt.claims', '{"aal":"aal2"}', false);
  assert public.is_operator() = true, 'operador con segundo factor no reconocido';
  assert (select count(*) from public.profiles) = 1, 'el operador ve perfiles ajenos';
  assert (select count(*) from public.support_grants) = 0, 'el operador ve concesiones ajenas';
end $$;

-- Un estudiante con aal2 no es operador.
do $$ begin perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false); end $$;
do $$ begin
  assert public.is_operator() = false, 'un estudiante pasa por operador';
end $$;

reset role;

-- test_audit_pseudonymized_on_delete (REQ-042): solo se puede quitar actor y dueño.
do $$ begin
  update public.audit_log set actor_id = null, owner_id = null
   where owner_id = '22222222-2222-2222-2222-222222222222';
  begin
    update public.audit_log set action = 'logout' where id = (select min(id) from public.audit_log);
    raise exception 'se pudo reescribir la auditoría';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.audit_log where id = (select min(id) from public.audit_log);
    raise exception 'se pudo borrar la auditoría';
  exception when insufficient_privilege then null;
  end;
end $$;

-- test_delete_account_cascades (REQ-042, parcial: tablas de FU-02)
do $$ begin
  delete from auth.users where id = '22222222-2222-2222-2222-222222222222';
  assert (select count(*) from public.profiles where id = '22222222-2222-2222-2222-222222222222') = 0, 'quedó el perfil';
  assert (select count(*) from public.consents where owner_id = '22222222-2222-2222-2222-222222222222') = 0, 'quedaron consentimientos';
end $$;
