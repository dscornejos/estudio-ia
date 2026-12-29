-- Velocidad de carga. Tres lecturas que la app pedía por partes, resueltas en una sola consulta, y las
-- políticas de acceso evaluando la sesión una vez por consulta en vez de una vez por fila.
-- Sin cambios en los datos ni en quién ve qué. Mediciones: design_docs/rendimiento_offline.md.
-- Reversión: supabase/rollbacks/20261229150000_velocidad.down.sql

-- ---------------------------------------------------------------------------
-- 1. auth.uid() → (select auth.uid()) en todas las políticas de public. Es la misma condición; escrita
--    así, Postgres la calcula una vez (https://supabase.com/docs/guides/database/postgres/row-level-security).
--    Una política nueva debe escribirse ya de esta forma.
-- ---------------------------------------------------------------------------
do $$
declare
  p record;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check from pg_policies
    where schemaname = 'public'
      and coalesce(qual, '') || coalesce(with_check, '') ~ 'auth\.uid\(\)'
      and coalesce(qual, '') || coalesce(with_check, '') !~* 'select auth\.uid\(\)'
  loop
    execute format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename)
      || case when p.qual is null then '' else ' using (' || replace(p.qual, 'auth.uid()', '(select auth.uid())') || ')' end
      || case when p.with_check is null then '' else ' with check (' || replace(p.with_check, 'auth.uid()', '(select auth.uid())') || ')' end;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Conteos de todos los cursos (inicio). Antes: tres consultas por curso.
-- ---------------------------------------------------------------------------
create function public.course_counts() returns table (course_id uuid, reviews bigint, fresh bigint, cards bigint, materials bigint)
language sql stable security invoker set search_path = '' as $$
  select c.id, coalesce(s.reviews, 0), coalesce(s.fresh, 0), coalesce(s.cards, 0), coalesce(u.materials, 0)
  from public.courses c
  left join (select cs.course_id, count(*) as cards, count(*) filter (where cs.last_reviewed_at is null) as fresh,
                    count(*) filter (where cs.last_reviewed_at is not null and cs.due_at <= now()) as reviews
             from public.card_schedule cs group by cs.course_id) s on s.course_id = c.id
  left join (select up.course_id, count(*) as materials
             from public.uploads up where up.status = 'listo' group by up.course_id) u on u.course_id = c.id;
$$;

-- ---------------------------------------------------------------------------
-- 3. Tarjetas distintas repasadas por día de Lima en los últimos 90 días (racha y meta). Antes: hasta
--    5000 repasos, en cinco viajes seguidos.
-- ---------------------------------------------------------------------------
create function public.review_days() returns table (day date, cards bigint)
language sql stable security invoker set search_path = '' as $$
  select (r.reviewed_at at time zone 'America/Lima')::date, count(distinct r.study_item_id)
  from public.reviews r
  where r.reviewed_at >= now() - interval '90 days'
  group by 1;
$$;

-- ---------------------------------------------------------------------------
-- 4. Lo respondido en los últimos 180 días para calcular el perfil, de lo más nuevo a lo más antiguo:
--    las 4000 respuestas más recientes y, si se pide una materia, también las 4000 suyas. Antes: hasta
--    ocho viajes seguidos de 1000 filas. Cada respuesta va como lista, sin repetir los nombres:
--    [curso, tema, tipo, puntaje, fecha, seguridad, motivo, dificultad].
-- ---------------------------------------------------------------------------
create function public.learner_recent(p_course_id uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_array(e.course_id, e.topic_id, e.kind, e.score, e.at, e.confidence, e.cause, e.difficulty)
                            order by e.at desc, e.study_item_id), '[]'::jsonb)
  from (
    select ev.*, row_number() over (order by ev.at desc, ev.study_item_id) as n,
           row_number() over (partition by ev.course_id order by ev.at desc, ev.study_item_id) as own
    from public.learner_events ev
    where ev.at >= now() - interval '180 days') e
  where e.n <= 4000 or (e.course_id = p_course_id and e.own <= 4000);
$$;

revoke all on function public.course_counts(), public.review_days(), public.learner_recent(uuid) from public, anon, authenticated;
grant execute on function public.course_counts(), public.review_days(), public.learner_recent(uuid) to authenticated;
