-- DU-07 · Tutor del curso: conversaciones, mensajes con su propia cola y búsqueda por relevancia.
-- Diseño: design_docs/tutor.md. Reversión: supabase/rollbacks/20261228224500_tutor.down.sql
--
-- El estudiante escribe solo con ask_tutor / retry_tutor_message / save_tutor_card; la respuesta la
-- escribe el worker (clave de servicio). El operador no tiene acceso (REQ-007).

alter table public.llm_usage drop constraint llm_usage_purpose_check;
alter table public.llm_usage add constraint llm_usage_purpose_check
  check (purpose in ('classify', 'generate', 'mock', 'tutor'));
-- El worker registra el consumo y lee el tope; explícito para no depender de los permisos por defecto
-- de la plataforma.
grant select, insert on public.llm_usage to service_role;

create table public.tutor_threads (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references auth.users (id) on delete cascade,
  course_id     uuid not null references public.courses (id) on delete cascade,
  -- Tarjeta, ejercicio o pregunta desde la que se abrió (opcional).
  study_item_id uuid references public.study_items (id) on delete set null,
  title         text not null check (char_length(title) between 1 and 100),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index tutor_threads_owner_course on public.tutor_threads (owner_id, course_id, updated_at desc);
create index tutor_threads_item on public.tutor_threads (study_item_id);

create table public.tutor_messages (
  id           uuid primary key default gen_random_uuid(),
  seq          bigint generated always as identity,
  thread_id    uuid not null references public.tutor_threads (id) on delete cascade,
  owner_id     uuid not null references auth.users (id) on delete cascade,
  role         text not null check (role in ('estudiante', 'tutor')),
  mode         text not null check (mode in ('explicar', 'guiar', 'feynman')),
  content      text check (char_length(content) between 1 and 2000),
  -- Respuesta ya verificada (web/lib/tutor/types.ts). Las citas van en reply.citations.
  reply        jsonb check (reply is null or jsonb_typeof(reply) = 'object'),
  status       text not null check (status in ('pendiente', 'en_curso', 'hecho', 'error')),
  error_code   text check (error_code is null or error_code ~ '^[a-z_]{1,40}$'),
  attempts     integer not null default 0 check (attempts >= 0),
  locked_at    timestamptz,
  -- Flashcard creada a partir de esta respuesta.
  card_item_id uuid references public.study_items (id) on delete set null,
  model        text not null default '' check (char_length(model) <= 100),
  created_at   timestamptz not null default now(),
  check (role = 'tutor' or (content is not null and status = 'hecho')),
  check (role = 'estudiante' or status <> 'hecho' or reply is not null)
);
create index tutor_messages_thread on public.tutor_messages (thread_id, seq);
create index tutor_messages_owner on public.tutor_messages (owner_id);
create index tutor_messages_card on public.tutor_messages (card_item_id);
create index tutor_messages_queue on public.tutor_messages (seq) where status in ('pendiente', 'en_curso');
-- Una sola respuesta en curso por conversación (evita la carrera de dos envíos simultáneos).
create unique index tutor_messages_one_active on public.tutor_messages (thread_id) where status in ('pendiente', 'en_curso');

alter table public.tutor_threads enable row level security;
alter table public.tutor_messages enable row level security;
create policy tutor_threads_select_own on public.tutor_threads for select to authenticated using (owner_id = auth.uid());
create policy tutor_threads_delete_own on public.tutor_threads for delete to authenticated using (owner_id = auth.uid());
create policy tutor_messages_select_own on public.tutor_messages for select to authenticated using (owner_id = auth.uid());
revoke all on public.tutor_threads, public.tutor_messages from anon, authenticated;
grant select, delete on public.tutor_threads to authenticated;
grant select on public.tutor_messages to authenticated;
grant select, insert, update, delete on public.tutor_threads, public.tutor_messages to service_role;

-- ---------------------------------------------------------------------------
-- Enviar un mensaje: crea la conversación si hace falta, guarda el mensaje y encola la respuesta.
-- EI404 materia, conversación o ítem ajenos · EI409 sin material listo · EI422 datos inválidos ·
-- EI423 ya hay una respuesta en curso en esta conversación, o tres en la cuenta.
-- ---------------------------------------------------------------------------
create function public.ask_tutor(p_course_id uuid, p_thread_id uuid, p_item_id uuid, p_mode text, p_content text)
returns table (thread_id uuid, message_id uuid)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_owner uuid := auth.uid();
  v_thread uuid := p_thread_id;
  v_content text := btrim(coalesce(p_content, ''), E' \t\r\n');
  v_message uuid;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if p_mode is null or p_mode not in ('explicar', 'guiar', 'feynman') or char_length(v_content) not between 1 and 2000 then
    raise exception 'datos inválidos' using errcode = 'EI422';
  end if;
  if not exists (select 1 from public.courses c where c.id = p_course_id and c.owner_id = v_owner) then
    raise exception 'materia no encontrada' using errcode = 'EI404';
  end if;
  if v_thread is not null and not exists (
    select 1 from public.tutor_threads t where t.id = v_thread and t.owner_id = v_owner and t.course_id = p_course_id) then
    raise exception 'conversación no encontrada' using errcode = 'EI404';
  end if;
  if v_thread is null and p_item_id is not null and not exists (
    select 1 from public.study_items i where i.id = p_item_id and i.owner_id = v_owner and i.course_id = p_course_id) then
    raise exception 'ítem no encontrado' using errcode = 'EI404';
  end if;
  if not exists (select 1 from public.chunks c join public.uploads u on u.id = c.upload_id
                 where c.course_id = p_course_id and c.owner_id = v_owner and u.status = 'listo') then
    raise exception 'sin material listo' using errcode = 'EI409';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_owner::text, 7));
  if (select count(*) from public.tutor_messages m where m.owner_id = v_owner and m.status in ('pendiente', 'en_curso')) >= 3
     or exists (select 1 from public.tutor_messages m where m.thread_id = v_thread and m.status in ('pendiente', 'en_curso')) then
    raise exception 'respuesta en curso' using errcode = 'EI423';
  end if;

  if v_thread is null then
    insert into public.tutor_threads (owner_id, course_id, study_item_id, title)
    values (v_owner, p_course_id, p_item_id, left(regexp_replace(v_content, '\s+', ' ', 'g'), 80))
    returning id into v_thread;
  else
    update public.tutor_threads t set updated_at = now() where t.id = v_thread;
  end if;
  insert into public.tutor_messages (thread_id, owner_id, role, mode, content, status)
  values (v_thread, v_owner, 'estudiante', p_mode, v_content, 'hecho');
  insert into public.tutor_messages (thread_id, owner_id, role, mode, status)
  values (v_thread, v_owner, 'tutor', p_mode, 'pendiente')
  returning id into v_message;
  return query select v_thread, v_message;
end $$;

-- Reintenta una respuesta fallida, solo si es la última de la conversación.
create function public.retry_tutor_message(p_message_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_thread uuid;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  select m.thread_id into v_thread from public.tutor_messages m
  where m.id = p_message_id and m.owner_id = v_owner and m.role = 'tutor';
  if v_thread is null then raise exception 'mensaje no encontrado' using errcode = 'EI404'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text, 7));
  if (select count(*) from public.tutor_messages m where m.owner_id = v_owner and m.status in ('pendiente', 'en_curso')) >= 3 then
    raise exception 'respuesta en curso' using errcode = 'EI423';
  end if;
  update public.tutor_messages m
  set status = 'pendiente', error_code = null, attempts = 0, locked_at = null
  where m.id = p_message_id and m.status = 'error'
    and m.seq = (select max(x.seq) from public.tutor_messages x where x.thread_id = v_thread);
  if not found then raise exception 'no se puede reintentar' using errcode = 'EI409'; end if;
  return v_thread;
end $$;

-- Guarda como flashcard la que propuso el tutor, con su cita ya verificada. Idempotente.
create function public.save_tutor_card(p_message_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_msg record;
  v_card jsonb;
  v_cite jsonb;
  v_chunk record;
  v_item uuid;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  select m.id, m.reply, m.card_item_id, m.model, t.course_id into v_msg
  from public.tutor_messages m join public.tutor_threads t on t.id = m.thread_id
  where m.id = p_message_id and m.owner_id = v_owner and m.role = 'tutor' and m.status = 'hecho'
  for update of m;
  if not found then raise exception 'mensaje no encontrado' using errcode = 'EI404'; end if;
  if v_msg.card_item_id is not null then return v_msg.card_item_id; end if;

  v_card := v_msg.reply -> 'card';
  v_cite := v_msg.reply -> 'citations' -> (v_card ->> 'cite')::integer;
  -- Sin tarjeta propuesta o con el archivo de la cita ya borrado no hay nada que guardar.
  if v_cite is null or v_cite ? 'deleted' or not exists (
    select 1 from public.uploads u where u.id = (v_cite ->> 'upload_id')::uuid and u.owner_id = v_owner) then
    raise exception 'sin tarjeta' using errcode = 'EI409';
  end if;
  select c.id, c.topic_id into v_chunk from public.chunks c
  where c.id = (v_cite ->> 'chunk_id')::uuid and c.owner_id = v_owner;

  insert into public.study_items (owner_id, course_id, topic_id, type, format, origin, body, source_chunk_id,
                                  source_upload_id, source_page, source_quote, model)
  values (v_owner, v_msg.course_id, v_chunk.topic_id, 'flashcard', 'tutor', 'inspirado',
          jsonb_build_object('front', v_card ->> 'front', 'back', v_card ->> 'back',
                             'options', '[]'::jsonb, 'solution_steps', '[]'::jsonb),
          v_chunk.id, (v_cite ->> 'upload_id')::uuid, (v_cite ->> 'page')::integer, v_cite ->> 'quote', v_msg.model)
  returning id into v_item;
  update public.tutor_messages set card_item_id = v_item where id = p_message_id;
  return v_item;
end $$;

-- ---------------------------------------------------------------------------
-- Cola: solo el worker, que renueva locked_at cada minuto mientras responde. Si deja de hacerlo
-- (se cayó), la respuesta se retoma una vez a los 3 min.
-- ---------------------------------------------------------------------------
create function public.claim_tutor_message() returns setof public.tutor_messages
language sql security definer set search_path = '' as $$
  update public.tutor_messages
  set status = 'error', error_code = 'abandonado', locked_at = null
  where status = 'en_curso' and attempts >= 2 and locked_at < now() - interval '3 minutes';

  update public.tutor_messages m
  set status = 'en_curso', attempts = m.attempts + 1, locked_at = now()
  where m.id = (
    select id from public.tutor_messages
    where status = 'pendiente' or (status = 'en_curso' and locked_at < now() - interval '3 minutes')
    order by seq
    for update skip locked
    limit 1)
  returning m.*;
$$;

-- Quita la cita (REQ-016) de los archivos que ya no existen; el resto de la respuesta se conserva.
create function public.tutor_reply_without_deleted(p_reply jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_set(p_reply, '{citations}', coalesce((
    select jsonb_agg(case
      when c.value ? 'deleted' or exists (select 1 from public.uploads u where u.id::text = c.value ->> 'upload_id') then c.value
      else '{"deleted": true}'::jsonb end order by c.ordinality)
    from jsonb_array_elements(p_reply -> 'citations') with ordinality c), '[]'::jsonb));
$$;

-- Guarda la respuesta si el trabajo sigue siendo de quien lo tomó (mismo número de intento).
create function public.finish_tutor_message(p_message_id uuid, p_attempt integer, p_reply jsonb, p_model text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.tutor_messages
  set status = 'hecho', reply = public.tutor_reply_without_deleted(p_reply), model = left(p_model, 100),
      error_code = null, locked_at = null
  where id = p_message_id and status = 'en_curso' and attempts = p_attempt;
  return found;
end $$;

create function public.tutor_messages_upload_gone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.tutor_messages m
  set reply = public.tutor_reply_without_deleted(m.reply)
  where m.owner_id = old.owner_id
    and m.reply @> jsonb_build_object('citations', jsonb_build_array(jsonb_build_object('upload_id', old.id::text)));
  return null;
end $$;
create trigger tutor_messages_upload_gone after delete on public.uploads
  for each row execute function public.tutor_messages_upload_gone();

-- ---------------------------------------------------------------------------
-- Búsqueda para el tutor (solo el worker): basta con que aparezca algún término, los raros pesan más
-- (IDF por ts_rank) y se buscan por prefijo. p_context (pregunta anterior, ítem de partida)
-- pesa menos que p_query. Si sobran huecos, se rellenan con el inicio de cada archivo (score 0).
-- ---------------------------------------------------------------------------
create function public.tutor_search(p_owner uuid, p_course_id uuid, p_query text, p_context text default '', p_limit integer default 8)
returns table (chunk_id uuid, upload_id uuid, kind text, page_start integer, page_end integer, content text, score real)
language sql stable security definer set search_path = '' as $$
  with terms as (
    select x.lexeme, max(x.w) as w,
           ('''' || x.lexeme || '''' || case when char_length(x.lexeme) >= 5 then ':*' else '' end)::tsquery as q
    from (
      select t.lexeme, 1.0 as w from unnest(to_tsvector('spanish', left(coalesce(p_query, ''), 4000))) t
      union all
      select t.lexeme, 0.35 from unnest(to_tsvector('spanish', left(coalesce(p_context, ''), 4000))) t) x
    where x.lexeme !~ '[''\\]'
    group by x.lexeme
    order by max(x.w) desc, char_length(x.lexeme) desc, x.lexeme
    limit 20),
  -- Sin contenido ni fts: aquí solo se necesita saber qué trozos hay.
  base as materialized (
    select c.id, c.upload_id, u.kind, c.chunk_index
    from public.chunks c join public.uploads u on u.id = c.upload_id
    where c.owner_id = p_owner and c.course_id = p_course_id and u.status = 'listo'),
  hits as materialized (
    select c.id, t.lexeme, t.w, ts_rank(c.fts, t.q) as r
    from terms t join public.chunks c on c.fts @@ t.q
    where c.owner_id = p_owner and c.course_id = p_course_id),
  idf as (
    select h.lexeme, ln(1 + (select count(*) from base)::numeric / count(*)) as v from hits h group by h.lexeme),
  scored as (
    select h.id, sum(h.w * i.v * h.r) as score from hits h join idf i using (lexeme) group by h.id),
  best as (
    select b.id, b.upload_id, b.kind, b.chunk_index, coalesce(s.score, 0) as score
    from base b left join scored s on s.id = b.id
    order by coalesce(s.score, 0) desc, b.chunk_index, b.upload_id
    limit least(greatest(coalesce(p_limit, 8), 1), 30))
  select b.id, b.upload_id, b.kind, c.page_start, c.page_end, c.content, b.score::real
  from best b join public.chunks c on c.id = b.id
  order by b.score desc, b.chunk_index, b.upload_id;
$$;

revoke all on function public.ask_tutor(uuid, uuid, uuid, text, text) from public, anon;
revoke all on function public.retry_tutor_message(uuid) from public, anon;
revoke all on function public.save_tutor_card(uuid) from public, anon;
revoke all on function public.claim_tutor_message() from public, anon, authenticated;
revoke all on function public.finish_tutor_message(uuid, integer, jsonb, text) from public, anon, authenticated;
revoke all on function public.tutor_reply_without_deleted(jsonb) from public, anon, authenticated;
revoke all on function public.tutor_messages_upload_gone() from public, anon, authenticated;
revoke all on function public.tutor_search(uuid, uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.ask_tutor(uuid, uuid, uuid, text, text), public.retry_tutor_message(uuid),
  public.save_tutor_card(uuid) to authenticated;
grant execute on function public.claim_tutor_message(), public.finish_tutor_message(uuid, integer, jsonb, text),
  public.tutor_search(uuid, uuid, text, text, integer) to service_role;
