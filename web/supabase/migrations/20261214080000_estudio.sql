-- FU-06 · Persistencia de lo que genera la IA: plan de estudio, ítems (flashcards, ejercicios,
-- preguntas), repaso espaciado y simulacros con intentos. Trabajos de generación en la misma cola.
-- Diseño: design_docs/data_model.md y design_docs/api_contracts.md.
-- Reversión: supabase/rollbacks/20261214080000_estudio.down.sql
--
-- Quién escribe qué:
-- - El worker (clave de servicio) crea planes, ítems y simulacros a partir de un trabajo.
-- - El estudiante (RLS) corrige su plan, bloquea o borra ítems, registra repasos e intentos.
-- - Solo las funciones enqueue_generation / submit_attempt hacen lo que necesita una regla de negocio.
-- Nada de esto guarda contenido del material fuera de los ítems del propio dueño (REQ-032: citas ≤ 50
-- palabras), y nada lo lee el operador (REQ-007).

-- ---------------------------------------------------------------------------
-- Cola de trabajos: la generación usa la misma tabla y el mismo claim_job().
-- result guarda solo cifras y códigos (nunca contenido).
-- ---------------------------------------------------------------------------
alter table public.jobs drop constraint jobs_kind_check;
alter table public.jobs
  add constraint jobs_kind_check check (kind in ('ingest', 'plan', 'flashcards', 'exercises', 'mock')),
  add column course_id  uuid references public.courses (id) on delete cascade,
  add column params     jsonb not null default '{}'::jsonb,
  add column result_ref uuid,
  add column result     jsonb,
  add constraint jobs_target_check check (
    (kind = 'ingest' and upload_id is not null) or (kind <> 'ingest' and course_id is not null));

create index jobs_owner_course_kind on public.jobs (owner_id, course_id, kind, status);
-- Una sola generación en curso por materia y tipo (evita la carrera de dos POST simultáneos).
create unique index jobs_one_active_generation on public.jobs (owner_id, course_id, kind)
  where kind <> 'ingest' and status in ('pendiente', 'en_curso');

-- claim_job con dos cambios: un trabajo abandonado que ya agotó sus intentos pasa a error en vez de
-- reclamarse para siempre, y la generación (llamadas al modelo, minutos) tiene un lease de 30 min.
create or replace function public.claim_job() returns setof public.jobs
language sql security definer set search_path = '' as $$
  update public.jobs
  set status = 'error', last_error_code = 'abandonado', locked_at = null, updated_at = now()
  where status = 'en_curso' and attempts >= 5
    and locked_at < now() - case when kind = 'ingest' then interval '15 minutes' else interval '30 minutes' end;

  update public.jobs j
  set status = 'en_curso', attempts = j.attempts + 1, locked_at = now(), updated_at = now()
  where j.id = (
    select id from public.jobs
    where (status = 'pendiente' and run_after <= now())
       or (status = 'en_curso'
           and locked_at < now() - case when kind = 'ingest' then interval '15 minutes' else interval '30 minutes' end)
    order by run_after
    for update skip locked
    limit 1)
  returning j.*;
$$;

-- ---------------------------------------------------------------------------
-- Plan de estudio (DU-02). El vigente es el más reciente del curso; regenerar crea otro.
-- ---------------------------------------------------------------------------
create table public.study_plans (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references auth.users (id) on delete cascade,
  course_id      uuid not null references public.courses (id) on delete cascade,
  subject        text not null check (char_length(subject) between 1 and 200),
  domain         text not null check (domain ~ '^[a-z_]{1,40}$'),
  level          text not null default '' check (char_length(level) <= 60),
  methodology_id text not null check (methodology_id ~ '^[a-z0-9-]{1,60}$'),
  methods        jsonb not null default '{}'::jsonb,
  rationale      text not null default '' check (char_length(rationale) <= 2000),
  confidence     numeric(3, 2) not null default 0 check (confidence between 0 and 1),
  fallback_used  boolean not null default false,
  model          text not null default '' check (char_length(model) <= 100),
  edited_at      timestamptz,
  created_at     timestamptz not null default now()
);

create index study_plans_owner_course on public.study_plans (owner_id, course_id, created_at desc);
alter table public.study_plans enable row level security;
create policy study_plans_select_own on public.study_plans for select to authenticated using (owner_id = auth.uid());
create policy study_plans_update_own on public.study_plans for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
revoke all on public.study_plans from anon, authenticated;
grant select on public.study_plans to authenticated;
-- Corregir la materia o el dominio; la API recalcula la metodología con la tabla determinista del
-- núcleo. El estudiante podría escribir otra metodología por PostgREST: solo afecta a su plan.
grant update (subject, domain, methodology_id, methods, edited_at) on public.study_plans to authenticated;

-- ---------------------------------------------------------------------------
-- Ítems generados (DU-03, DU-04, DU-05). Sin trozo de origen no se guardan (cero invención).
-- Si se borra el archivo citado, el ítem queda marcado y sin la cita (REQ-016).
-- ---------------------------------------------------------------------------
create table public.study_items (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references auth.users (id) on delete cascade,
  course_id        uuid not null references public.courses (id) on delete cascade,
  topic_id         uuid references public.topics (id) on delete set null,
  job_id           uuid references public.jobs (id) on delete set null,
  type             text not null check (type in ('flashcard', 'exercise', 'mcq', 'open')),
  format           text not null default '' check (format ~ '^[a-z0-9_]{0,40}$'),
  origin           text not null check (origin in ('extraido', 'inspirado')),
  body             jsonb not null check (jsonb_typeof(body) = 'object'),
  source_chunk_id  uuid references public.chunks (id) on delete set null,
  source_upload_id uuid references public.uploads (id) on delete set null,
  source_page      integer check (source_page is null or source_page >= 1),
  source_quote     text check (source_quote is null or char_length(source_quote) <= 400),
  source_deleted   boolean not null default false,
  blocked          boolean not null default false,
  -- Pregunta de un simulacro: la API no la lista con los demás ítems ni muestra su respuesta antes de
  -- corregir (podría leerla por PostgREST: solo se engaña a sí mismo; riesgo aceptado).
  in_mock          boolean not null default false,
  model            text not null default '' check (char_length(model) <= 100),
  created_at       timestamptz not null default now(),
  -- La cita se conserva mientras exista el archivo; el trozo puede cambiar al reprocesarlo.
  check (source_deleted or (source_upload_id is not null and source_quote is not null and source_page is not null))
);

create index study_items_owner_course_type on public.study_items (owner_id, course_id, type, created_at desc, id desc);
create index study_items_job on public.study_items (job_id);
create index study_items_chunk on public.study_items (source_chunk_id);
create index study_items_upload on public.study_items (source_upload_id);

-- Borrar el archivo (FK on delete set null) deja el ítem sin cita y marcado (REQ-016). Si solo
-- desaparece el trozo (reprocesar el archivo), el ítem conserva archivo, página y cita.
create function public.study_items_source_gone() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.source_upload_id is not null and new.source_upload_id is null then
    new.source_deleted := true;
    new.source_quote := null;
    new.source_chunk_id := null;
  end if;
  return new;
end $$;

create trigger study_items_source_gone before update of source_chunk_id, source_upload_id on public.study_items
  for each row execute function public.study_items_source_gone();

alter table public.study_items enable row level security;
create policy study_items_select_own on public.study_items for select to authenticated using (owner_id = auth.uid());
create policy study_items_update_own on public.study_items for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and (topic_id is null or exists (
    select 1 from public.topics t where t.id = topic_id and t.owner_id = auth.uid() and t.course_id = study_items.course_id)));
create policy study_items_delete_own on public.study_items for delete to authenticated using (owner_id = auth.uid());
revoke all on public.study_items from anon, authenticated;
grant select, delete on public.study_items to authenticated;
grant update (blocked, topic_id) on public.study_items to authenticated;

-- ---------------------------------------------------------------------------
-- Repaso espaciado (DU-03). Cada repaso guarda el estado resultante; el vigente es el último.
-- El cálculo (SM-2 simplificado, igual que web/lib/study/scheduler.ts) lo hace record_review().
-- ---------------------------------------------------------------------------
create table public.reviews (
  id            bigint generated always as identity primary key,
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  study_item_id uuid not null references public.study_items (id) on delete cascade,
  grade         smallint not null check (grade between 1 and 4),
  ease          numeric(4, 2) not null check (ease between 1.3 and 5),
  interval_days integer not null check (interval_days between 0 and 36500),
  reps          integer not null check (reps >= 0),
  due_at        timestamptz not null,
  reviewed_at   timestamptz not null default now()
);

create index reviews_owner_item on public.reviews (owner_id, study_item_id, reviewed_at desc);
create index reviews_owner_due on public.reviews (owner_id, due_at);

alter table public.reviews enable row level security;
create policy reviews_select_own on public.reviews for select to authenticated using (owner_id = auth.uid());
revoke all on public.reviews from anon, authenticated;
grant select on public.reviews to authenticated;  -- escribir: solo con record_review()

-- Estado vigente de cada flashcard: la nueva vence ya; si no, la fecha de su último repaso.
create view public.card_schedule with (security_invoker = true) as
  select i.id as study_item_id, i.owner_id, i.course_id, i.topic_id,
         coalesce(r.due_at, i.created_at) as due_at,
         coalesce(r.ease, 2.5) as ease, coalesce(r.interval_days, 0) as interval_days,
         coalesce(r.reps, 0) as reps, r.grade as last_grade, r.reviewed_at as last_reviewed_at
  from public.study_items i
  left join lateral (
    select rv.due_at, rv.ease, rv.interval_days, rv.reps, rv.grade, rv.reviewed_at
    from public.reviews rv
    where rv.study_item_id = i.id
    order by rv.reviewed_at desc, rv.id desc
    limit 1) r on true
  where i.type = 'flashcard' and not i.blocked;

revoke all on public.card_schedule from anon, authenticated;
grant select on public.card_schedule to authenticated;

-- Registra un repaso (1 otra vez, 2 difícil, 3 bien, 4 fácil) y calcula el siguiente con SM-2
-- simplificado. Así el estudiante no puede inventar fechas ni intervalos.
create function public.record_review(p_item_id uuid, p_grade integer) returns public.reviews
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_prev record;
  v_ease numeric;
  v_reps integer;
  v_interval integer;
  v_row public.reviews;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if p_grade is null or p_grade not between 1 and 4 then raise exception 'nota inválida' using errcode = 'EI422'; end if;
  if not exists (select 1 from public.study_items
                 where id = p_item_id and owner_id = v_owner and type = 'flashcard' and not blocked) then
    raise exception 'tarjeta no encontrada' using errcode = 'EI404';
  end if;
  select ease, interval_days, reps into v_prev from public.card_schedule
  where study_item_id = p_item_id and owner_id = v_owner;

  if p_grade = 1 then
    v_ease := greatest(1.3, v_prev.ease - 0.2);
    v_reps := 0;
    v_interval := 1;
  else
    v_ease := least(5, greatest(1.3, v_prev.ease + case p_grade when 4 then 0.15 when 2 then -0.15 else 0 end));
    v_reps := v_prev.reps + 1;
    v_interval := case
      when v_reps = 1 then case when p_grade = 4 then 4 else 1 end
      when v_reps = 2 then case when p_grade = 4 then 8 else 3 end
      else round(v_prev.interval_days * case p_grade when 2 then 1.2 when 4 then v_ease * 1.3 else v_ease end)
    end;
    v_interval := least(36500, greatest(1, v_interval));
  end if;

  insert into public.reviews (owner_id, study_item_id, grade, ease, interval_days, reps, due_at)
  values (v_owner, p_item_id, p_grade, v_ease, v_interval, v_reps, now() + make_interval(days => v_interval))
  returning * into v_row;
  return v_row;
end $$;

revoke all on function public.record_review(uuid, integer) from public, anon;
grant execute on function public.record_review(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Simulacros (DU-04): examen, sus preguntas (ítems) e intentos.
-- ---------------------------------------------------------------------------
create table public.mock_exams (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references auth.users (id) on delete cascade,
  course_id      uuid not null references public.courses (id) on delete cascade,
  job_id         uuid references public.jobs (id) on delete set null,
  title          text not null check (char_length(title) between 1 and 200),
  blueprint      jsonb not null default '{}'::jsonb,
  time_limit_min integer not null check (time_limit_min between 5 and 240),
  warnings       text[] not null default '{}',
  created_at     timestamptz not null default now()
);

create index mock_exams_owner_course on public.mock_exams (owner_id, course_id, created_at desc);
alter table public.mock_exams enable row level security;
create policy mock_exams_select_own on public.mock_exams for select to authenticated using (owner_id = auth.uid());
create policy mock_exams_delete_own on public.mock_exams for delete to authenticated using (owner_id = auth.uid());
revoke all on public.mock_exams from anon, authenticated;
grant select, delete on public.mock_exams to authenticated;

create table public.mock_questions (
  mock_exam_id  uuid not null references public.mock_exams (id) on delete cascade,
  position      integer not null check (position >= 1),
  owner_id      uuid not null references auth.users (id) on delete cascade,
  study_item_id uuid not null references public.study_items (id) on delete cascade,
  points        numeric(5, 2) not null default 1 check (points > 0),
  primary key (mock_exam_id, position)
);

create index mock_questions_item on public.mock_questions (study_item_id);
alter table public.mock_questions enable row level security;
create policy mock_questions_select_own on public.mock_questions for select to authenticated using (owner_id = auth.uid());
revoke all on public.mock_questions from anon, authenticated;
grant select on public.mock_questions to authenticated;

create table public.mock_attempts (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  mock_exam_id uuid not null references public.mock_exams (id) on delete cascade,
  answers      jsonb not null default '{}'::jsonb,
  -- Por pregunta: {study_item_id: {correct: bool|null, points}}; null = se autoevalúa (abierta o ejercicio).
  grading      jsonb,
  score        numeric(7, 2),
  max_score    numeric(7, 2),
  started_at   timestamptz not null default now(),
  submitted_at timestamptz
);

create index mock_attempts_owner_exam on public.mock_attempts (owner_id, mock_exam_id, started_at desc);
alter table public.mock_attempts enable row level security;
create policy mock_attempts_select_own on public.mock_attempts for select to authenticated using (owner_id = auth.uid());
create policy mock_attempts_insert_own on public.mock_attempts for insert to authenticated
  with check (owner_id = auth.uid() and exists (
    select 1 from public.mock_exams m where m.id = mock_exam_id and m.owner_id = auth.uid()));
revoke all on public.mock_attempts from anon, authenticated;
grant select on public.mock_attempts to authenticated;
grant insert (mock_exam_id) on public.mock_attempts to authenticated;

-- Envía las respuestas y corrige: las de opción múltiple se comparan con la correcta (body.back);
-- abiertas y ejercicios quedan para autoevaluación con la respuesta modelo y la cita.
-- p_answers: {"<study_item_id>": "texto de la opción elegida o respuesta libre", ...}
create function public.submit_attempt(p_attempt_id uuid, p_answers jsonb) returns public.mock_attempts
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
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'respuestas inválidas' using errcode = 'EI422';
  end if;
  select * into v_attempt from public.mock_attempts where id = p_attempt_id and owner_id = v_owner for update;
  if not found then raise exception 'intento no encontrado' using errcode = 'EI404'; end if;
  if v_attempt.submitted_at is not null then raise exception 'ya enviado' using errcode = 'EI409'; end if;

  for q in
    select mq.study_item_id, mq.points, i.type, i.body
    from public.mock_questions mq join public.study_items i on i.id = mq.study_item_id
    where mq.mock_exam_id = v_attempt.mock_exam_id and mq.owner_id = v_owner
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
  set answers = p_answers, grading = v_grading, score = v_score, max_score = v_max, submitted_at = now()
  where id = p_attempt_id
  returning * into v_attempt;
  return v_attempt;
end $$;

revoke all on function public.submit_attempt(uuid, jsonb) from public, anon;
grant execute on function public.submit_attempt(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Encolar una generación. Idempotente: si ya hay un trabajo igual pendiente o en curso para el
-- curso, devuelve ese. Sin material listo no hay nada que generar (409).
-- ---------------------------------------------------------------------------
create function public.enqueue_generation(p_course_id uuid, p_kind text, p_params jsonb default '{}'::jsonb)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_job uuid;
  v_params jsonb := coalesce(p_params, '{}'::jsonb);
  v_count integer;
  v_max integer;
  v_time integer;
  v_existing jsonb;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if not exists (select 1 from public.courses where id = p_course_id and owner_id = v_owner) then
    raise exception 'materia no encontrada' using errcode = 'EI404';
  end if;
  if p_kind is null or p_kind not in ('plan', 'flashcards', 'exercises', 'mock') then
    raise exception 'tipo de generación inválido' using errcode = 'EI422';
  end if;
  if jsonb_typeof(v_params) <> 'object' then raise exception 'parámetros inválidos' using errcode = 'EI422'; end if;

  -- Solo se guardan parámetros conocidos y dentro de rango.
  v_max := case p_kind when 'flashcards' then 50 when 'exercises' then 20 when 'mock' then 60 else 0 end;
  if p_kind = 'plan' then
    v_params := '{}'::jsonb;
  else
    begin
      v_count := coalesce((v_params ->> 'count')::integer, case p_kind when 'mock' then 20 else 10 end);
      v_time := (v_params ->> 'time_limit_min')::integer;
    exception when others then
      raise exception 'parámetros inválidos' using errcode = 'EI422';
    end;
    if v_count < 1 or v_count > v_max then raise exception 'cantidad fuera de rango' using errcode = 'EI422'; end if;
    if v_time is not null and (v_time < 5 or v_time > 240) then
      raise exception 'tiempo fuera de rango' using errcode = 'EI422';
    end if;
    if v_params ? 'topic_id' and v_params ->> 'topic_id' is not null and not exists (
      select 1 from public.topics t
      where t.id::text = v_params ->> 'topic_id' and t.owner_id = v_owner and t.course_id = p_course_id) then
      raise exception 'tema no encontrado' using errcode = 'EI404';
    end if;
    v_params := jsonb_strip_nulls(jsonb_build_object(
      'count', v_count, 'time_limit_min', v_time, 'topic_id', v_params ->> 'topic_id'));
  end if;

  if not exists (select 1 from public.chunks c join public.uploads u on u.id = c.upload_id
                 where c.course_id = p_course_id and c.owner_id = v_owner and u.status = 'listo') then
    raise exception 'sin material listo' using errcode = 'EI409';
  end if;

  -- La misma petición repetida devuelve el mismo trabajo; otra distinta espera a que termine (409).
  select id, params into v_job, v_existing from public.jobs
  where owner_id = v_owner and course_id = p_course_id and kind = p_kind and status in ('pendiente', 'en_curso')
  limit 1;
  if v_job is not null then
    if v_existing = v_params then return v_job; end if;
    raise exception 'generación en curso' using errcode = 'EI423';
  end if;

  begin
    insert into public.jobs (owner_id, kind, course_id, params) values (v_owner, p_kind, p_course_id, v_params)
    returning id into v_job;
  exception when unique_violation then
    raise exception 'generación en curso' using errcode = 'EI423';
  end;
  return v_job;
end $$;

revoke all on function public.enqueue_generation(uuid, text, jsonb) from public, anon;
grant execute on function public.enqueue_generation(uuid, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- El worker (service_role) escribe planes, ítems y simulacros; no se depende de los privilegios por
-- defecto de la plataforma.
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.study_plans, public.study_items, public.reviews,
  public.mock_exams, public.mock_questions, public.mock_attempts to service_role;
grant select on public.card_schedule to service_role;
