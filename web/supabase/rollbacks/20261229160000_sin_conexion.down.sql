-- Deshace 20261229160000_sin_conexion.sql: record_review vuelve a la versión de 20261229020000_aprendizaje.sql.
-- Los repasos guardados se conservan; solo se pierde el identificador del dispositivo.
drop function if exists public.record_reviews(jsonb);
drop function if exists public.offline_cards();
drop function if exists public.record_review(uuid, integer, uuid, timestamptz);
drop index if exists public.reviews_owner_client;
alter table public.reviews drop column if exists client_id;

create function public.record_review(p_item_id uuid, p_grade integer) returns public.reviews
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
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
  if not exists (select 1 from public.study_items
                 where id = p_item_id and owner_id = v_owner and type = 'flashcard' and not blocked) then
    raise exception 'tarjeta no encontrada' using errcode = 'EI404';
  end if;
  select ease, base_days, factor, reps, course_id, topic_id, last_reviewed_at into v_prev from public.card_schedule
  where study_item_id = p_item_id and owner_id = v_owner;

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
    v_elapsed := extract(epoch from now() - v_prev.last_reviewed_at) / 86400.0;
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
    select c.exam_date - (now() at time zone 'America/Lima')::date,
           public.exam_target(p_item_id, c.exam_date) - (now() at time zone 'America/Lima')::date into v_exam_days, v_cap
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

  insert into public.reviews (owner_id, study_item_id, grade, ease, interval_days, reps, due_at, base_days, factor, reason)
  values (v_owner, p_item_id, p_grade, v_ease, v_interval, v_reps, now() + make_interval(days => v_interval), v_base, v_factor, v_reason)
  returning * into v_row;
  return v_row;
end $$;
revoke all on function public.record_review(uuid, integer) from public, anon;
grant execute on function public.record_review(uuid, integer) to authenticated;
