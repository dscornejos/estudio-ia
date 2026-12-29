-- Deshace 20261229150000_velocidad.sql. No toca datos.
drop function if exists public.course_counts();
drop function if exists public.review_days();
drop function if exists public.learner_recent(uuid);
do $$
declare
  p record;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check from pg_policies
    where schemaname = 'public' and coalesce(qual, '') || coalesce(with_check, '') ~* 'select auth\.uid\(\)'
  loop
    execute format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename)
      || case when p.qual is null then '' else ' using (' || regexp_replace(p.qual, '\( *select auth\.uid\(\) as uid\)', 'auth.uid()', 'gi') || ')' end
      || case when p.with_check is null then '' else ' with check (' || regexp_replace(p.with_check, '\( *select auth\.uid\(\) as uid\)', 'auth.uid()', 'gi') || ')' end;
  end loop;
end $$;
