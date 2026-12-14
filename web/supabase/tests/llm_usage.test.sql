-- Tests de FU-04 (llm_usage). Se ejecutan con supabase/tests/run.sh.
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'uso1@example.test',
   '{"display_name":"Uno","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'uso2@example.test',
   '{"display_name":"Dos","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');

-- Consumo antiguo (mes pasado) que no debe contar para el tope.
insert into public.llm_usage (owner_id, purpose, model, input_tokens, output_tokens, at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'generate', 'claude-opus-5-5', 1000, 1000, now() - interval '40 days');

set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false); end $$;

-- test_insert_own_sets_owner_and_sums_month
insert into public.llm_usage (purpose, model, input_tokens, output_tokens) values ('classify', 'claude-opus-5-5', 100, 20);
insert into public.llm_usage (purpose, model, input_tokens, output_tokens) values ('generate', 'claude-opus-5-5', 300, 80);
do $$ begin
  assert (select count(*) from public.llm_usage) = 3, 'el dueño debe ver sus 3 filas';
  assert public.llm_tokens_this_month() = 500, 'la suma del mes debe ser 500 (sin el mes pasado)';
end $$;

-- test_cannot_insert_for_another_owner
do $$ begin
  begin
    insert into public.llm_usage (owner_id, purpose, model, input_tokens, output_tokens)
      values ('aaaaaaaa-0000-0000-0000-000000000002', 'generate', 'x', 1, 1);
    assert false, 'no debe poder fijar owner_id';
  exception when insufficient_privilege then null;
  end;
end $$;

-- test_cannot_update_or_delete
do $$ begin
  begin
    update public.llm_usage set input_tokens = 0;
    assert false, 'no debe poder editar el consumo';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.llm_usage;
    assert false, 'no debe poder borrar el consumo';
  exception when insufficient_privilege then null;
  end;
end $$;

-- test_bad_purpose_rejected
do $$ begin
  begin
    insert into public.llm_usage (purpose, model, input_tokens, output_tokens) values ('chat', 'x', 1, 1);
    assert false, 'propósito inválido aceptado';
  exception when check_violation then null;
  end;
end $$;

-- test_absurd_token_count_rejected
do $$ begin
  begin
    insert into public.llm_usage (purpose, model, input_tokens, output_tokens) values ('generate', 'x', 2147483647, 1);
    assert false, 'conteo absurdo aceptado';
  exception when check_violation then null;
  end;
end $$;

-- test_other_account_isolated
do $$ begin perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000002', false); end $$;
do $$ begin
  assert (select count(*) from public.llm_usage) = 0, 'otra cuenta no debe ver el consumo ajeno';
  assert public.llm_tokens_this_month() = 0, 'la suma de otra cuenta debe ser 0';
end $$;

reset role;
\echo 'llm_usage: ok'
