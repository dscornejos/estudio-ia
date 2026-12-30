-- Recordatorios de repaso en el celular (avisos web). Cada persona los activa por dispositivo y elige la
-- hora (de Lima). Las claves de los avisos y el secreto del reloj viven aquí, solo para la clave de servicio:
-- no hay variables nuevas que configurar. Diseño: design_docs/recordatorios.md.
-- Reversión: supabase/rollbacks/20261230170000_recordatorios.down.sql

create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users (id) on delete cascade,
  -- La app envía a esta dirección: solo se admiten los servicios de avisos de los navegadores.
  endpoint   text not null unique check (length(endpoint) <= 1000 and endpoint ~
    '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'),
  p256dh     text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}={0,2}$'),
  auth       text not null check (auth ~ '^[A-Za-z0-9_-]{16,44}={0,2}$'),
  created_at timestamptz not null default now()
);
create index push_subscriptions_owner on public.push_subscriptions (owner_id);
alter table public.push_subscriptions enable row level security;
create policy push_subscriptions_select_own on public.push_subscriptions for select to authenticated
  using (owner_id = (select auth.uid()));
create policy push_subscriptions_delete_own on public.push_subscriptions for delete to authenticated
  using (owner_id = (select auth.uid()));
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;
grant select, delete on public.push_subscriptions to service_role;

create table public.reminder_settings (
  owner_id  uuid primary key references auth.users (id) on delete cascade,
  hour      smallint not null default 19 check (hour between 0 and 23),
  -- Último día de Lima ya atendido: como mucho un aviso al día.
  last_day  date,
  tested_at timestamptz
);
alter table public.reminder_settings enable row level security;
create policy reminder_settings_select_own on public.reminder_settings for select to authenticated
  using (owner_id = (select auth.uid()));
revoke all on public.reminder_settings from anon, authenticated;
grant select on public.reminder_settings to authenticated;
grant select on public.reminder_settings to service_role;

-- Una sola fila. app_url lo escribe la app publicada (https): en la base local queda vacío y el reloj no llama.
create table public.reminder_config (
  id            boolean primary key default true check (id),
  vapid_public  text,
  vapid_private text,
  cron_secret   text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  app_url       text check (app_url ~ '^https://[^/]+$')
);
alter table public.reminder_config enable row level security;
revoke all on public.reminder_config from anon, authenticated;
grant select, update on public.reminder_config to service_role;
insert into public.reminder_config default values;

-- Guarda este dispositivo para la cuenta de la sesión. Si antes era de otra cuenta, pasa a esta.
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
  -- Como mucho 5 dispositivos por cuenta: se olvida el más antiguo.
  delete from public.push_subscriptions where id in (
    select id from public.push_subscriptions where owner_id = me order by created_at desc, id offset 4);
  insert into public.push_subscriptions (owner_id, endpoint, p256dh, auth) values (me, p_endpoint, p_p256dh, p_auth);
end $$;

-- Si la hora elegida ya pasó hoy, el primer aviso es mañana.
create function public.set_reminder_hour(p_hour integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  passed date := case when extract(hour from now() at time zone 'America/Lima') >= p_hour
                      then (now() at time zone 'America/Lima')::date end;
begin
  if me is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  insert into public.reminder_settings as s (owner_id, hour, last_day) values (me, p_hour, passed)
  on conflict (owner_id) do update set hour = excluded.hour, last_day = coalesce(excluded.last_day, s.last_day);
end $$;

-- El aviso de prueba, como mucho cada 30 segundos.
create function public.take_reminder_test() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.reminder_settings set tested_at = now()
  where owner_id = auth.uid() and (tested_at is null or tested_at < now() - interval '30 seconds');
  return found;
end $$;

-- A quién le toca ya: su hora llegó hace menos de 3 horas (si el reloj se cayó, no se avisa de madrugada),
-- hoy no se le ha atendido y tiene algún dispositivo.
create function public.reminders_pending(p_now timestamptz) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select s.owner_id from public.reminder_settings s
  where extract(hour from p_now at time zone 'America/Lima') between s.hour and s.hour + 2
    and (s.last_day is null or s.last_day < (p_now at time zone 'America/Lima')::date)
    and exists (select 1 from public.push_subscriptions p where p.owner_id = s.owner_id);
$$;

-- Marca el día como atendido y devuelve lo necesario para decidir si hay algo que repasar.
create function public.claim_reminders(p_now timestamptz default now())
returns table (owner_id uuid, reviews bigint, fresh bigint, done bigint, daily integer)
language sql security definer set search_path = '' as $$
  with claimed as (
    update public.reminder_settings s set last_day = (p_now at time zone 'America/Lima')::date
    where s.owner_id in (select public.reminders_pending(p_now) limit 100)
      and (s.last_day is null or s.last_day < (p_now at time zone 'America/Lima')::date)
    returning s.owner_id)
  select c.owner_id,
         (select count(*) from public.card_schedule cs
           where cs.owner_id = c.owner_id and cs.last_reviewed_at is not null and cs.due_at <= p_now),
         (select count(*) from public.card_schedule cs where cs.owner_id = c.owner_id and cs.last_reviewed_at is null),
         (select count(distinct r.study_item_id) from public.reviews r
           where r.owner_id = c.owner_id
             and r.reviewed_at >= (p_now at time zone 'America/Lima')::date::timestamp at time zone 'America/Lima'),
         coalesce((select p.daily_cards from public.study_preferences p where p.owner_id = c.owner_id), 30)::integer
  from claimed c;
$$;

-- El reloj (cada 10 minutos) solo llama a la app cuando a alguien le toca.
create function public.ping_reminders() returns void
language plpgsql security definer set search_path = '' as $$
declare
  cfg public.reminder_config;
begin
  select * into cfg from public.reminder_config;
  if cfg.app_url is null or not exists (select 1 from public.reminders_pending(now())) then return; end if;
  perform net.http_post(
    url := cfg.app_url || '/api/reminders/run',
    headers := jsonb_build_object('authorization', 'Bearer ' || cfg.cron_secret, 'content-type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
end $$;

revoke all on function public.save_push_subscription(text, text, text), public.set_reminder_hour(integer),
  public.take_reminder_test(), public.reminders_pending(timestamptz), public.claim_reminders(timestamptz),
  public.ping_reminders() from public, anon, authenticated;
grant execute on function public.save_push_subscription(text, text, text), public.set_reminder_hour(integer),
  public.take_reminder_test() to authenticated;
grant execute on function public.claim_reminders(timestamptz) to service_role;

-- El reloj usa pg_cron y pg_net (incluidos en Supabase). Donde no existan (Postgres de las pruebas), se salta.
do $$
begin
  if (select count(*) from pg_available_extensions where name in ('pg_cron', 'pg_net')) = 2 then
    create extension if not exists pg_net with schema extensions;
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('estudiora-recordatorios', '*/10 * * * *', 'select public.ping_reminders()');
  end if;
exception when others then
  raise warning 'recordatorios: no se pudo programar el reloj (%)', sqlerrm;
end $$;
