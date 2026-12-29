-- Se pierden los contadores. No se borra nada de la persona.
create or replace function public.login_failed(p_pair text, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.login_attempts (key_hash, scope) values (p_pair, 'pair'), (p_ip, 'ip');
end $$;
alter table public.mock_attempts drop constraint mock_attempts_answers_size;
alter table public.study_plans drop constraint study_plans_methods_size;
do $$ declare t regclass; begin
  for t in select tgrelid::regclass from pg_trigger where tgfoid = 'public.count_write()'::regprocedure loop
    execute format('drop trigger count_write on %s', t);
  end loop;
end $$;
drop function public.count_write();
drop table public.write_counts;
drop function public.text_used(uuid, uuid);
alter table public.uploads drop column text_chars;
