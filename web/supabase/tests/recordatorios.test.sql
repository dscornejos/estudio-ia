-- Recordatorios de repaso (20261230170000_recordatorios.sql). Cuentas propias: Gil aaaa0001…, Hana aaaa0002….
\set ON_ERROR_STOP 1
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaa0001-0000-4000-8000-000000000000', 'gil.avisos@example.test',
   '{"display_name":"Gil","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}'),
  ('aaaa0002-0000-4000-8000-000000000000', 'hana.avisos@example.test',
   '{"display_name":"Hana","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');

set role authenticated;
select set_config('request.jwt.claim.sub', 'aaaa0001-0000-4000-8000-000000000000', false);
select public.save_push_subscription('https://web.push.apple.com/abc', repeat('A', 87), repeat('B', 22));
select public.set_reminder_hour(19);

-- test_only_push_services: la app no envía a direcciones cualesquiera.
do $$ declare u text; begin
  foreach u in array array['https://ejemplo.test/x', 'https://fcm.googleapis.com.ejemplo.test/x', 'https://ejemplo.test/fcm.googleapis.com/x', 'http://fcm.googleapis.com/x'] loop
    begin
      perform public.save_push_subscription(u, repeat('A', 87), repeat('B', 22));
      assert false, 'se aceptó ' || u;
    exception when check_violation then null;
    end;
  end loop;
end $$;

-- test_no_direct_writes: ni insertar ni leer la configuración.
do $$ begin
  begin
    insert into public.push_subscriptions (owner_id, endpoint, p256dh, auth)
    values ('aaaa0001-0000-4000-8000-000000000000', 'https://web.push.apple.com/z', repeat('A', 87), repeat('B', 22));
    assert false, 'inserción directa';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.reminder_config;
    assert false, 'config visible';
  exception when insufficient_privilege then null; end;
end $$;

-- test_device_moves_and_cap: el mismo dispositivo pasa a la otra cuenta; como mucho 5 por cuenta.
select set_config('request.jwt.claim.sub', 'aaaa0002-0000-4000-8000-000000000000', false);
do $$ begin assert (select count(*) from public.push_subscriptions) = 0, 'Hana ve dispositivos ajenos'; end $$;
do $$ begin
  for i in 1..7 loop perform public.save_push_subscription('https://fcm.googleapis.com/fcm/send/h' || i, repeat('A', 87), repeat('B', 22)); end loop;
  assert (select count(*) from public.push_subscriptions) = 5, 'tope de dispositivos';
  perform public.save_push_subscription('https://web.push.apple.com/abc', repeat('A', 87), repeat('B', 22));
  delete from public.push_subscriptions where endpoint like '%fcm%';
end $$;
select set_config('request.jwt.claim.sub', 'aaaa0001-0000-4000-8000-000000000000', false);
do $$ begin
  assert (select count(*) from public.push_subscriptions) = 0, 'el dispositivo seguía en la cuenta anterior';
  perform public.save_push_subscription('https://web.push.apple.com/abc', repeat('A', 87), repeat('B', 22));
  assert public.take_reminder_test(), 'primera prueba';
  assert not public.take_reminder_test(), 'segunda prueba seguida';
end $$;

-- test_one_per_day: toca a su hora (Lima), una sola vez al día y nunca fuera de la ventana de 3 horas.
reset role;
update public.reminder_settings set last_day = null;
do $$
declare g constant uuid := 'aaaa0001-0000-4000-8000-000000000000';
begin
  assert not exists (select 1 from public.claim_reminders('2027-01-10 18:59-05') where owner_id = g), 'antes de su hora';
  assert not exists (select 1 from public.claim_reminders('2027-01-10 22:00-05') where owner_id = g), 'demasiado tarde';
  assert exists (select 1 from public.claim_reminders('2027-01-10 19:00-05') where owner_id = g), 'a su hora';
  assert not exists (select 1 from public.claim_reminders('2027-01-10 19:10-05') where owner_id = g), 'dos en un día';
  assert exists (select 1 from public.claim_reminders('2027-01-11 21:50-05') where owner_id = g), 'al día siguiente';
end $$;
select public.ping_reminders();  -- sin app_url no llama a nadie (ni necesita pg_net)
