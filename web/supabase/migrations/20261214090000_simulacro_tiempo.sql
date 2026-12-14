-- Simulacros: el tiempo límite lo hace cumplir el servidor y las preguntas bloqueadas no cuentan.
-- - mock_attempts.late: true si se envió después de started_at + time_limit_min (+2 min de gracia).
--   Se corrige igual (el estudiante ve su resultado), pero el progreso no lo cuenta.
-- - submit_attempt ignora los ítems que el estudiante bloqueó (blocked = true).
-- Rollback: supabase/rollbacks/20261214090000_simulacro_tiempo.down.sql

alter table public.mock_attempts add column late boolean not null default false;

create or replace function public.submit_attempt(p_attempt_id uuid, p_answers jsonb) returns public.mock_attempts
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_attempt public.mock_attempts;
  v_grading jsonb := '{}'::jsonb;
  v_score numeric := 0;
  v_max numeric := 0;
  q record;
  v_answer text;
  v_correct boolean;
  v_limit integer;
  v_late boolean;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'respuestas inválidas' using errcode = 'EI422';
  end if;
  select * into v_attempt from public.mock_attempts where id = p_attempt_id and owner_id = v_owner for update;
  if not found then raise exception 'intento no encontrado' using errcode = 'EI404'; end if;
  if v_attempt.submitted_at is not null then raise exception 'ya enviado' using errcode = 'EI409'; end if;
  select time_limit_min into v_limit from public.mock_exams where id = v_attempt.mock_exam_id;
  -- El reloj lo pone el servidor: 2 minutos de gracia por red; fuera de plazo se corrige igual pero
  -- queda marcado y no cuenta para el progreso.
  v_late := now() > v_attempt.started_at + make_interval(mins => coalesce(v_limit, 0) + 2);

  for q in
    select mq.study_item_id, mq.points, i.type, i.body
    from public.mock_questions mq join public.study_items i on i.id = mq.study_item_id
    where mq.mock_exam_id = v_attempt.mock_exam_id and mq.owner_id = v_owner and not i.blocked
    order by mq.position
  loop
    v_answer := p_answers ->> q.study_item_id::text;
    if q.type = 'mcq' then
      v_max := v_max + q.points;
      v_correct := v_answer is not null and v_answer = (q.body ->> 'back');
      if v_correct then v_score := v_score + q.points; end if;
      v_grading := v_grading || jsonb_build_object(q.study_item_id::text,
        jsonb_build_object('correct', v_correct, 'points', case when v_correct then q.points else 0 end));
    else
      v_grading := v_grading || jsonb_build_object(q.study_item_id::text,
        jsonb_build_object('correct', null, 'points', null));
    end if;
  end loop;

  update public.mock_attempts
  set answers = p_answers, grading = v_grading, score = v_score, max_score = v_max, late = v_late, submitted_at = now()
  where id = p_attempt_id
  returning * into v_attempt;
  return v_attempt;
end $$;

revoke all on function public.submit_attempt(uuid, jsonb) from public, anon;
grant execute on function public.submit_attempt(uuid, jsonb) to authenticated;
