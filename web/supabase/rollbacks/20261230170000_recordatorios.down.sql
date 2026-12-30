do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'estudiora-recordatorios';
  end if;
end $$;
drop function public.ping_reminders();
drop function public.claim_reminders(timestamptz);
drop function public.reminders_pending(timestamptz);
drop function public.take_reminder_test();
drop function public.set_reminder_hour(integer);
drop function public.save_push_subscription(text, text, text);
drop table public.reminder_config;
drop table public.reminder_settings;
drop table public.push_subscriptions;
