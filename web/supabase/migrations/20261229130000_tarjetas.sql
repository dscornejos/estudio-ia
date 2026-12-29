-- Tarjetas a mano: crear, editar, buscar, etiquetar e importar (Anki y CSV). Las tarjetas propias o
-- importadas no tienen cita del material. Plan: planning/tarjetas.md.
-- Reversión: supabase/rollbacks/20261229130000_tarjetas.down.sql

-- ---------------------------------------------------------------------------
-- 1. Esquema. Dos orígenes nuevos sin cita obligatoria, etiquetas y marca de edición.
-- ---------------------------------------------------------------------------
alter table public.study_items drop constraint study_items_origin_check;
alter table public.study_items add constraint study_items_origin_check
  check (origin in ('extraido', 'inspirado', 'propio', 'importado'));

-- La regla "sin cita solo si se borró el archivo" es un check sin nombre propio: se busca por su contenido.
do $$
declare v_name text;
begin
  select conname into v_name from pg_constraint
  where conrelid = 'public.study_items'::regclass and contype = 'c'
    and pg_get_constraintdef(oid) like '%source_deleted%';
  execute format('alter table public.study_items drop constraint %I', v_name);
end $$;
alter table public.study_items
  add constraint study_items_source_check check (
    source_deleted or origin in ('propio', 'importado')
    or (source_upload_id is not null and source_quote is not null and source_page is not null)),
  add column tags      text[] not null default '{}' check (cardinality(tags) <= 10),
  add column edited_at timestamptz;

-- ---------------------------------------------------------------------------
-- 2. Etiquetas limpias: sin espacios sobrantes, ≤ 40 caracteres, sin repetidas, máximo 10.
-- ---------------------------------------------------------------------------
create function public.clean_tags(p_tags jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(t order by n), '{}') from (
    select t, min(n) as n from (
      select btrim(left(btrim(regexp_replace(e.value, '\s+', ' ', 'g')), 40)) as t, e.ordinality as n
      from jsonb_array_elements_text(case when jsonb_typeof(p_tags) = 'array' then p_tags else '[]'::jsonb end)
        with ordinality e) x
    where t <> ''
    group by t order by min(n) limit 10) y;
$$;
revoke all on function public.clean_tags(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Crear (a mano o al importar). p_cards: [{"front", "back", "tags"?, "topic_id"?}], máximo 200 por
--    llamada. Una tarjeta igual (mismo anverso y reverso) en la materia se salta, así que reintentar un
--    lote no duplica nada. Tope por cuenta: 20 000 tarjetas y 10 millones de caracteres.
-- ---------------------------------------------------------------------------
create function public.create_cards(p_course_id uuid, p_origin text, p_cards jsonb)
returns table (created integer, skipped integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_owner uuid := auth.uid();
  v_total integer;
  v_chars bigint;
  v_created integer;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if not exists (select 1 from public.courses where id = p_course_id and owner_id = v_owner) then
    raise exception 'materia no encontrada' using errcode = 'EI404';
  end if;
  if p_origin is null or p_origin not in ('propio', 'importado') or p_cards is null or jsonb_typeof(p_cards) <> 'array'
     or jsonb_array_length(p_cards) not between 1 and 200 then
    raise exception 'datos inválidos' using errcode = 'EI422';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_cards) c
    where jsonb_typeof(c.value) <> 'object'
       or jsonb_typeof(c.value -> 'front') is distinct from 'string'
       or jsonb_typeof(c.value -> 'back') is distinct from 'string'
       or char_length(btrim(c.value ->> 'front', E' \t\r\n')) not between 1 and 2000
       or char_length(btrim(c.value ->> 'back', E' \t\r\n')) not between 1 and 4000
       or (c.value ->> 'topic_id' is not null and not exists (
             select 1 from public.topics t
             where t.id::text = c.value ->> 'topic_id' and t.owner_id = v_owner and t.course_id = p_course_id))) then
    raise exception 'tarjeta inválida' using errcode = 'EI422';
  end if;

  -- Una alta a la vez por cuenta: sin esto dos lotes simultáneos se saltan el tope y los repetidos.
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text, 11));

  with input as (
    select btrim(c.value ->> 'front', E' \t\r\n') as front, btrim(c.value ->> 'back', E' \t\r\n') as back,
           public.clean_tags(c.value -> 'tags') as tags, (c.value ->> 'topic_id')::uuid as topic_id, c.ordinality as n
    from jsonb_array_elements(p_cards) with ordinality c
  ), fresh as (
    select distinct on (i.front, i.back) i.* from input i
    where not exists (
      select 1 from public.study_items s
      where s.owner_id = v_owner and s.course_id = p_course_id and s.type = 'flashcard'
        and s.body ->> 'front' = i.front and s.body ->> 'back' = i.back)
    order by i.front, i.back, i.n
  )
  insert into public.study_items (owner_id, course_id, topic_id, type, origin, body, tags, created_at)
  select v_owner, p_course_id, f.topic_id, 'flashcard', p_origin,
         jsonb_build_object('front', f.front, 'back', f.back, 'options', '[]'::jsonb, 'solution_steps', '[]'::jsonb),
         -- Un microsegundo entre tarjetas conserva el orden del archivo al listar y repasar.
         f.tags, clock_timestamp() + f.n * interval '1 microsecond'
  from fresh f order by f.n;
  get diagnostics v_created = row_count;

  -- Tope de cantidad y de texto (~10 millones de caracteres): la búsqueda recorre todo lo de la materia.
  select count(*), coalesce(sum(char_length(body ->> 'front') + char_length(body ->> 'back')), 0) into v_total, v_chars
  from public.study_items where owner_id = v_owner and type = 'flashcard';
  if v_created > 0 and (v_total > 20000 or v_chars > 10000000) then raise exception 'máximo de tarjetas' using errcode = 'EI432'; end if;

  return query select v_created, jsonb_array_length(p_cards) - v_created;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Editar una tarjeta propia, sea cual sea su origen. Conserva la cita, el calendario y el resto del
--    cuerpo; edited_at avisa de que el texto ya no es el que se verificó contra el material.
-- ---------------------------------------------------------------------------
create function public.update_card(p_item_id uuid, p_front text, p_back text, p_topic_id uuid, p_tags jsonb)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_front text := btrim(coalesce(p_front, ''), E' \t\r\n');
  v_back text := btrim(coalesce(p_back, ''), E' \t\r\n');
  v_item record;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  select course_id, body into v_item from public.study_items
  where id = p_item_id and owner_id = v_owner and type = 'flashcard' for update;
  if not found then raise exception 'tarjeta no encontrada' using errcode = 'EI404'; end if;
  if char_length(v_front) not between 1 and 2000 or char_length(v_back) not between 1 and 4000 then
    raise exception 'tarjeta inválida' using errcode = 'EI422';
  end if;
  if p_topic_id is not null and not exists (
    select 1 from public.topics where id = p_topic_id and owner_id = v_owner and course_id = v_item.course_id) then
    raise exception 'tema no encontrado' using errcode = 'EI404';
  end if;
  update public.study_items
  set body = body || jsonb_build_object('front', v_front, 'back', v_back), topic_id = p_topic_id,
      tags = public.clean_tags(p_tags),
      edited_at = case when v_item.body ->> 'front' = v_front and v_item.body ->> 'back' = v_back
                       then edited_at else now() end
  where id = p_item_id;
  return p_item_id;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Acciones sobre varias tarjetas de una materia (máximo 500). Devuelve cuántas cambiaron.
-- ---------------------------------------------------------------------------
create function public.bulk_cards(p_course_id uuid, p_ids uuid[], p_action text, p_topic_id uuid default null, p_tag text default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_tag text := (public.clean_tags(jsonb_build_array(coalesce(p_tag, ''))))[1];
  v_count integer;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if not exists (select 1 from public.courses where id = p_course_id and owner_id = v_owner) then
    raise exception 'materia no encontrada' using errcode = 'EI404';
  end if;
  if p_action is null or p_action not in ('ocultar', 'mostrar', 'borrar', 'mover', 'etiquetar', 'quitar_etiqueta')
     or coalesce(cardinality(p_ids), 0) not between 1 and 500
     or (p_action in ('etiquetar', 'quitar_etiqueta') and v_tag is null) then
    raise exception 'datos inválidos' using errcode = 'EI422';
  end if;
  if p_action = 'mover' and p_topic_id is not null and not exists (
    select 1 from public.topics where id = p_topic_id and owner_id = v_owner and course_id = p_course_id) then
    raise exception 'tema no encontrado' using errcode = 'EI404';
  end if;

  if p_action = 'borrar' then
    delete from public.study_items
    where id = any (p_ids) and owner_id = v_owner and course_id = p_course_id and type = 'flashcard';
  else
    update public.study_items set
      blocked = case p_action when 'ocultar' then true when 'mostrar' then false else blocked end,
      topic_id = case p_action when 'mover' then p_topic_id else topic_id end,
      tags = case
        when p_action = 'etiquetar' and not (v_tag = any (tags)) and cardinality(tags) < 10 then tags || v_tag
        when p_action = 'quitar_etiqueta' then array_remove(tags, v_tag)
        else tags end
    where id = any (p_ids) and owner_id = v_owner and course_id = p_course_id and type = 'flashcard';
  end if;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Buscar y listar. Sin distinguir mayúsculas ni tildes; el texto se busca literal (sin comodines).
--    Corre con los permisos de quien llama: RLS limita a lo propio.
-- ---------------------------------------------------------------------------
create function public.fold_text(p text) returns text
language sql immutable set search_path = '' as $$
  select translate(lower(coalesce(p, '')), 'áàäâéèëêíìïîóòöôúùüûñ', 'aaaaeeeeiiiioooouuuun');
$$;
revoke all on function public.fold_text(text) from public, anon, authenticated;
grant execute on function public.fold_text(text) to authenticated, service_role;

create function public.search_cards(
  p_course_id uuid, p_query text default null, p_topic_id uuid default null, p_no_topic boolean default false,
  p_tag text default null, p_hidden boolean default false, p_limit integer default 50, p_offset integer default 0,
  p_oldest_first boolean default false)
returns table (id uuid, topic_id uuid, origin text, format text, front text, back text, tags text[],
               edited boolean, total bigint)
language sql stable security invoker set search_path = '' as $$
  select i.id, i.topic_id, i.origin, i.format, i.body ->> 'front', i.body ->> 'back', i.tags,
         i.edited_at is not null, count(*) over ()
  from public.study_items i
  where i.course_id = p_course_id and i.type = 'flashcard' and i.blocked = coalesce(p_hidden, false)
    and (p_topic_id is null or i.topic_id = p_topic_id)
    and (not coalesce(p_no_topic, false) or i.topic_id is null)
    and (p_tag is null or p_tag = any (i.tags))
    and (p_query is null or strpos(public.fold_text((i.body ->> 'front') || ' ' || (i.body ->> 'back')), public.fold_text(p_query)) > 0)
  order by case when p_oldest_first then i.created_at end asc, i.created_at desc, i.id
  limit least(greatest(coalesce(p_limit, 50), 1), 1000)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

create function public.card_tags(p_course_id uuid) returns table (tag text, cards bigint)
language sql stable security invoker set search_path = '' as $$
  select t.tag, count(*) from public.study_items i cross join lateral unnest(i.tags) as t(tag)
  where i.course_id = p_course_id and i.type = 'flashcard'
  group by t.tag order by t.tag limit 500;
$$;

revoke all on function
  public.create_cards(uuid, text, jsonb), public.update_card(uuid, text, text, uuid, jsonb),
  public.bulk_cards(uuid, uuid[], text, uuid, text),
  public.search_cards(uuid, text, uuid, boolean, text, boolean, integer, integer, boolean), public.card_tags(uuid)
  from public, anon, authenticated;
grant execute on function
  public.create_cards(uuid, text, jsonb), public.update_card(uuid, text, text, uuid, jsonb),
  public.bulk_cards(uuid, uuid[], text, uuid, text),
  public.search_cards(uuid, text, uuid, boolean, text, boolean, integer, integer, boolean), public.card_tags(uuid)
  to authenticated;
