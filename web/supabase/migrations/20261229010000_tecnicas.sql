-- Técnicas de estudio: registro de sesiones y fichas de tema (Cornell, tabla comparativa y línea de
-- tiempo), generadas con una sola llamada a la IA por tema. Plan: planning/tecnicas.md.
-- Reversión: supabase/rollbacks/20261229010000_tecnicas.down.sql

-- ---------------------------------------------------------------------------
-- Sesiones. Las técnicas no cambian el calendario de flashcards; las respuestas a ejercicios se guardan
-- además en practice_answers, como siempre.
-- ---------------------------------------------------------------------------
create table public.technique_sessions (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users (id) on delete cascade,
  course_id  uuid not null references public.courses (id) on delete cascade,
  topic_id   uuid references public.topics (id) on delete set null,
  technique  text not null check (technique ~ '^[a-z-]{1,40}$'),
  -- 0-1; null si la técnica no se puntúa (audio).
  score      numeric(4, 3) check (score between 0 and 1),
  items      integer not null check (items between 0 and 500),
  duration_s integer not null check (duration_s between 0 and 14400),
  -- [{"item_id": uuid, "score": 0-1}], solo ítems propios del curso.
  results    jsonb not null default '[]'::jsonb check (jsonb_typeof(results) = 'array'),
  created_at timestamptz not null default now()
);
create index technique_sessions_owner_course on public.technique_sessions (owner_id, course_id, created_at desc);
create index technique_sessions_course on public.technique_sessions (course_id);
create index technique_sessions_topic on public.technique_sessions (topic_id);

alter table public.technique_sessions enable row level security;
create policy technique_sessions_select_own on public.technique_sessions for select to authenticated using (owner_id = auth.uid());
revoke all on public.technique_sessions from anon, authenticated;
grant select on public.technique_sessions to authenticated;  -- escribir: solo con record_technique()
grant select, insert, update, delete on public.technique_sessions to service_role;

create function public.record_technique(
  p_course_id uuid, p_technique text, p_topic_id uuid, p_score numeric, p_items integer, p_duration_s integer,
  p_results jsonb default '[]'::jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_results jsonb;
  v_id uuid;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if not exists (select 1 from public.courses where id = p_course_id and owner_id = v_owner)
     or (p_topic_id is not null and not exists (
       select 1 from public.topics where id = p_topic_id and owner_id = v_owner and course_id = p_course_id)) then
    raise exception 'materia o tema no encontrado' using errcode = 'EI404';
  end if;
  if p_technique is null or p_technique !~ '^[a-z-]{1,40}$'
     or p_items is null or p_items not between 0 and 500 or p_duration_s is null or p_duration_s < 0
     or (p_score is not null and p_score not between 0 and 1)
     or p_results is null or jsonb_typeof(p_results) <> 'array' or jsonb_array_length(p_results) > 200 then
    raise exception 'datos inválidos' using errcode = 'EI422';
  end if;
  -- Solo se guardan los ítems del propio curso y las notas en rango; lo demás se ignora.
  select coalesce(jsonb_agg(jsonb_build_object('item_id', i.id, 'score', x.score) order by x.n), '[]'::jsonb) into v_results
  from (
    select r.value ->> 'item_id' as item_id, r.ordinality as n,
           case when jsonb_typeof(r.value -> 'score') = 'number' then (r.value ->> 'score')::numeric end as score
    from jsonb_array_elements(p_results) with ordinality r
    where jsonb_typeof(r.value) = 'object') x
  join public.study_items i on i.id::text = x.item_id and i.owner_id = v_owner and i.course_id = p_course_id
  where x.score between 0 and 1;

  insert into public.technique_sessions (owner_id, course_id, topic_id, technique, score, items, duration_s, results)
  values (v_owner, p_course_id, p_topic_id, p_technique, p_score, p_items, least(p_duration_s, 14400), v_results)
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Fichas de tema. body: contenido ya verificado; cada línea cita por índice una entrada de sources
-- ([{upload_id, page, quote}]). La vigente es la más reciente del tema.
-- ---------------------------------------------------------------------------
create table public.topic_sheets (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users (id) on delete cascade,
  course_id  uuid not null references public.courses (id) on delete cascade,
  topic_id   uuid not null references public.topics (id) on delete cascade,
  job_id     uuid references public.jobs (id) on delete set null,
  body       jsonb not null check (jsonb_typeof(body) = 'object'),
  sources    jsonb not null check (jsonb_typeof(sources) = 'array'),
  model      text not null default '' check (char_length(model) <= 100),
  created_at timestamptz not null default now()
);
create index topic_sheets_owner_course on public.topic_sheets (owner_id, course_id, topic_id, created_at desc);
create index topic_sheets_course on public.topic_sheets (course_id);
create index topic_sheets_topic on public.topic_sheets (topic_id);
create index topic_sheets_job on public.topic_sheets (job_id);

alter table public.topic_sheets enable row level security;
create policy topic_sheets_select_own on public.topic_sheets for select to authenticated using (owner_id = auth.uid());
create policy topic_sheets_delete_own on public.topic_sheets for delete to authenticated using (owner_id = auth.uid());
revoke all on public.topic_sheets from anon, authenticated;
grant select, delete on public.topic_sheets to authenticated;
grant select, insert, update, delete on public.topic_sheets to service_role;

-- Al borrar un archivo se quitan sus citas (REQ-016); el resto de la ficha se conserva.
create function public.topic_sheets_upload_gone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.topic_sheets s
  set sources = (
    select jsonb_agg(case when e.value ->> 'upload_id' = old.id::text then '{"deleted": true}'::jsonb else e.value end order by e.ordinality)
    from jsonb_array_elements(s.sources) with ordinality e)
  where s.owner_id = old.owner_id
    and s.sources @> jsonb_build_array(jsonb_build_object('upload_id', old.id::text));
  return null;
end $$;
create trigger topic_sheets_upload_gone after delete on public.uploads
  for each row execute function public.topic_sheets_upload_gone();

-- ---------------------------------------------------------------------------
-- Encolar una ficha: misma cola y mismas reglas que las demás generaciones (una en curso por materia y
-- tipo; la misma petición devuelve el mismo trabajo).
-- ---------------------------------------------------------------------------
alter table public.jobs drop constraint jobs_kind_check;
alter table public.jobs
  add constraint jobs_kind_check check (kind in ('ingest', 'plan', 'flashcards', 'exercises', 'mock', 'sheet'));

create function public.enqueue_sheet(p_course_id uuid, p_topic_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_job record;
  v_id uuid;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if p_topic_id is null or not exists (
    select 1 from public.topics where id = p_topic_id and owner_id = v_owner and course_id = p_course_id) then
    raise exception 'tema no encontrado' using errcode = 'EI404';
  end if;
  if not exists (select 1 from public.chunks c join public.uploads u on u.id = c.upload_id
                 where c.course_id = p_course_id and c.owner_id = v_owner and u.status = 'listo') then
    raise exception 'sin material listo' using errcode = 'EI409';
  end if;
  select id, params ->> 'focus_topic_id' as topic into v_job from public.jobs
  where owner_id = v_owner and course_id = p_course_id and kind = 'sheet' and status in ('pendiente', 'en_curso')
  limit 1;
  if found then
    if v_job.topic = p_topic_id::text then return v_job.id; end if;
    raise exception 'generación en curso' using errcode = 'EI423';
  end if;
  begin
    insert into public.jobs (owner_id, kind, course_id, params)
    values (v_owner, 'sheet', p_course_id, jsonb_build_object('focus_topic_id', p_topic_id))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'generación en curso' using errcode = 'EI423';
  end;
  return v_id;
end $$;

revoke all on function public.record_technique(uuid, text, uuid, numeric, integer, integer, jsonb) from public, anon, authenticated;
revoke all on function public.enqueue_sheet(uuid, uuid) from public, anon, authenticated;
revoke all on function public.topic_sheets_upload_gone() from public, anon, authenticated;
grant execute on function public.record_technique(uuid, text, uuid, numeric, integer, integer, jsonb),
  public.enqueue_sheet(uuid, uuid) to authenticated;
