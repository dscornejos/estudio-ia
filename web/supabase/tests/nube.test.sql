-- Tests de 20261228220000_nube.sql. Se ejecutan con supabase/tests/run.sh.
\set ON_ERROR_STOP 1

-- test_signup_open_when_list_is_empty
insert into auth.users (id, email, raw_user_meta_data) values
  ('bbbbbbbb-0000-0000-0000-000000000001', 'abierto@example.test',
   '{"display_name":"A","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');

insert into public.signup_allowlist values (encode(sha256(convert_to('invitada@example.test', 'UTF8')), 'hex'));

-- test_signup_closed_for_others
do $$ begin
  begin
    insert into auth.users (email, raw_user_meta_data) values
      ('otra@example.test', '{"display_name":"B","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');
    raise exception 'debía rechazarse' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
end $$;

-- test_signup_allowed_ignores_case
insert into auth.users (email, raw_user_meta_data) values
  ('Invitada@Example.test', '{"display_name":"C","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');

-- test_tables_are_private
do $$ declare r text; t text; begin
  foreach r in array array['anon', 'authenticated'] loop
    foreach t in array array['public.signup_allowlist', 'public.job_llm_responses'] loop
      assert not has_table_privilege(r, t, 'select, insert, update, delete'), r || ' no debe acceder a ' || t;
    end loop;
  end loop;
end $$;

delete from public.signup_allowlist;
delete from auth.users where email in ('abierto@example.test', 'Invitada@Example.test');
