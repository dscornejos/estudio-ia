-- Repaso sin conexión: guardar después lo que se respondió sin internet, con su hora real, una sola vez.
-- Diseño: design_docs/rendimiento_offline.md.
-- Reversión: supabase/rollbacks/20261229160000_sin_conexion.down.sql

-- Identificador que pone el dispositivo al responder. Reenviar la misma respuesta no crea otro repaso.
alter table public.reviews add column client_id uuid;
create unique index reviews_owner_client on public.reviews (owner_id, client_id) where client_id is not null;

-- ---------------------------------------------------------------------------
-- 1. record_review admite el identificador y la hora en que se respondió. Con dos argumentos hace lo mismo
--    que antes. El intervalo parte del último repaso anterior a esa hora: si entretanto se repasó la misma
--    tarjeta en otro dispositivo, la respuesta queda en el historial y manda la más reciente.
-- ---------------------------------------------------------------------------
drop function public.record_review(uuid, integer);
create function public.record_review(p_item_id uuid, p_grade integer, p_client_id uuid default null, p_reviewed_at timestamptz default null)
returns public.reviews
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_at timestamptz;
  v_prev record;
  v_ease numeric;
  v_reps integer;
  v_base integer;
  v_interval integer;
  v_factor numeric := 1;
  v_reason text := 'normal';
  v_exam_days integer;
  v_cap integer;
  v_elapsed numeric;
  v_row public.reviews;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if p_grade is null or p_grade not between 1 and 4 then raise exception 'nota inválida' using errcode = 'EI422'; end if;
  if p_client_id is not null then
    -- Dos pestañas pueden enviar la misma cola a la vez: la segunda espera y encuentra lo ya guardado.
    perform pg_advisory_xact_lock(hashtextextended(v_owner::text, 13));
    select * into v_row from public.reviews where owner_id = v_owner and client_id = p_client_id;
    if found then return v_row; end if;
  end if;

  select i.course_id, i.topic_id, i.created_at into v_prev from public.study_items i
  where i.id = p_item_id and i.owner_id = v_owner and i.type = 'flashcard' and not i.blocked;
  if not found then raise exception 'tarjeta no encontrada' using errcode = 'EI404'; end if;
  -- Ni en el futuro ni antes de que existiera la tarjeta, diga lo que diga el reloj del dispositivo.
  v_at := least(now(), greatest(v_prev.created_at, coalesce(p_reviewed_at, now())));

  select i.course_id, i.topic_id, coalesce(r.ease, 2.5) as ease, coalesce(r.base_days, r.interval_days, 0) as base_days,
         coalesce(r.factor, 1) as factor, coalesce(r.reps, 0) as reps, r.reviewed_at as last_reviewed_at
  into v_prev
  from public.study_items i
  left join lateral (
    select rv.* from public.reviews rv
    where rv.study_item_id = i.id and rv.reviewed_at <= v_at
    order by rv.reviewed_at desc, rv.id desc limit 1) r on true
  where i.id = p_item_id;

  if p_grade = 1 then
    v_ease := greatest(1.3, v_prev.ease - 0.2);
    v_reps := 0;
    v_base := 1;
  else
    v_ease := least(5, greatest(1.3, v_prev.ease + case p_grade when 4 then 0.15 when 2 then -0.15 else 0 end));
    v_reps := v_prev.reps + 1;
    v_base := case
      when v_reps = 1 then case when p_grade = 4 then 4 else 1 end
      when v_reps = 2 then case when p_grade = 4 then 8 else 3 end
      else round(v_prev.base_days * case p_grade when 2 then 1.2 when 4 then v_ease * 1.3 else v_ease end)
    end;
    -- Repaso muy adelantado (por el examen): acertar tan pronto no prueba que aguante más, así que el
    -- intervalo no crece como si hubiera esperado completo.
    v_elapsed := extract(epoch from v_at - v_prev.last_reviewed_at) / 86400.0;
    if v_reps >= 3 and v_elapsed < 0.6 * v_prev.base_days * v_prev.factor then
      v_ease := v_prev.ease;
      v_base := greatest(v_prev.base_days, round(v_elapsed * v_ease));
    end if;
    v_base := least(36500, greatest(1, v_base));
  end if;
  v_interval := v_base;

  if v_base >= 2 then
    v_factor := public.personal_factor(v_owner, v_prev.course_id, v_prev.topic_id);
    v_interval := least(36500, greatest(1, round(v_base * v_factor)));
    v_reason := case when v_interval < v_base and v_factor <= 0.85 then 'olvido' when v_interval > v_base and v_factor >= 1.15 then 'memoria' else 'normal' end;
    -- Con examen a la vista, toda tarjeta vuelve antes de esa fecha: en su día (exam_target) o, si ya pasó, la víspera.
    select c.exam_date - (v_at at time zone 'America/Lima')::date,
           public.exam_target(p_item_id, c.exam_date) - (v_at at time zone 'America/Lima')::date into v_exam_days, v_cap
    from public.courses c
    where c.id = v_prev.course_id
      and not exists (select 1 from public.learner_settings ls where ls.owner_id = v_owner and not ls.adapt_intervals);
    if v_exam_days >= 2 then
      if v_cap < 1 then v_cap := v_exam_days - 1; end if;
      if v_interval > v_cap then
        v_interval := v_cap;
        v_reason := 'examen';
      end if;
    end if;
  end if;

  insert into public.reviews (owner_id, study_item_id, grade, ease, interval_days, reps, due_at, reviewed_at, base_days, factor, reason, client_id)
  values (v_owner, p_item_id, p_grade, v_ease, v_interval, v_reps, v_at + make_interval(days => v_interval), v_at, v_base, v_factor, v_reason, p_client_id)
  returning * into v_row;
  return v_row;
end $$;
revoke all on function public.record_review(uuid, integer, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.record_review(uuid, integer, uuid, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Varias respuestas de una vez (máximo 50), de la más antigua a la más nueva.
--    p_reviews: [{"id": uuid, "card_id": uuid, "grade": 1-4, "age_s": segundos desde que se respondió}]
--    Se manda la antigüedad y no la hora: así un reloj mal puesto en el dispositivo no cambia el calendario.
--    Devuelve [{"id", "status": "guardada" | "descartada", "interval_days", "reason"}]. Descartada: la tarjeta
--    ya no existe o está oculta; reintentar no serviría.
-- ---------------------------------------------------------------------------
create function public.record_reviews(p_reviews jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e record;
  v_row public.reviews;
  v_out jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if p_reviews is null or jsonb_typeof(p_reviews) <> 'array' or jsonb_array_length(p_reviews) not between 1 and 50 then
    raise exception 'datos inválidos' using errcode = 'EI422';
  end if;
  for e in
    select x.id, x.card_id, x.grade, greatest(0, least(coalesce(x.age_s, 0), 315360000)) as age_s
    from rows from (jsonb_to_recordset(p_reviews) as (id uuid, card_id uuid, grade integer, age_s double precision))
         with ordinality as x(id, card_id, grade, age_s, n)
    order by 4 desc, x.n -- con la misma antigüedad (reloj adelantado), en el orden en que se respondieron
  loop
    if e.id is null then raise exception 'datos inválidos' using errcode = 'EI422'; end if;
    begin
      v_row := public.record_review(e.card_id, e.grade, e.id, now() - make_interval(secs => e.age_s));
      v_out := v_out || jsonb_build_object('id', e.id, 'status', 'guardada', 'interval_days', v_row.interval_days, 'reason', v_row.reason);
    exception when sqlstate 'EI404' then
      v_out := v_out || jsonb_build_object('id', e.id, 'status', 'descartada');
    end;
  end loop;
  return v_out;
end $$;
revoke all on function public.record_reviews(jsonb) from public, anon, authenticated;
grant execute on function public.record_reviews(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Lo que se guarda en el dispositivo: tarjetas que vencen en los próximos 7 días, hasta 200 por curso
--    (primero lo que ya toca y, dentro de eso, lo ya repasado, que se puede olvidar). Solo lo necesario para repasarlas.
-- ---------------------------------------------------------------------------
create function public.offline_cards() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with due as (
    select s.*, row_number() over (partition by s.course_id order by (s.due_at > now()), (s.last_reviewed_at is null), s.due_at, s.study_item_id) as n
    from public.card_schedule s
    where s.due_at <= now() + interval '7 days'
  ), decks as (
    select d.course_id, jsonb_agg(jsonb_build_object(
             'id', i.id, 'front', i.body ->> 'front', 'back', coalesce(i.body ->> 'back', ''), 'topic', t.name,
             'file', case when i.source_deleted then null else u.file_name end, 'page', i.source_page,
             'due_at', d.due_at, 'interval_days', d.interval_days, 'ease', d.ease, 'reps', d.reps, 'fresh', d.last_reviewed_at is null) order by d.n) as cards
    from due d
    join public.study_items i on i.id = d.study_item_id
    left join public.topics t on t.id = i.topic_id
    left join public.uploads u on u.id = i.source_upload_id
    where d.n <= 200
    group by d.course_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'cards', k.cards) order by c.created_at desc), '[]'::jsonb)
  from decks k join public.courses c on c.id = k.course_id;
$$;
revoke all on function public.offline_cards() from public, anon, authenticated;
grant execute on function public.offline_cards() to authenticated;
