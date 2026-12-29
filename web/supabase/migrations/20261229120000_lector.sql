-- DU-10 · Lector del material: subrayados con nota, flashcard desde un subrayado y página donde se quedó.
-- Diseño: design_docs/lector.md. Reversión: supabase/rollbacks/20261229120000_lector.down.sql
--
-- El fragmento lo copia la base del texto de la página: el cliente solo manda posiciones (en caracteres
-- Unicode, como substr). Así la cita de la flashcard es siempre literal. El operador no tiene acceso (REQ-007).

create table public.highlights (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users (id) on delete cascade,
  course_id    uuid not null references public.courses (id) on delete cascade,
  upload_id    uuid not null references public.uploads (id) on delete cascade,
  page         integer not null check (page >= 1),
  start_at     integer not null check (start_at >= 0),
  end_at       integer not null,
  kind         text not null check (kind in ('importante', 'dato', 'duda')),
  quote        text not null check (char_length(quote) between 1 and 1500),
  note         text not null default '' check (char_length(note) <= 2000),
  -- Última flashcard creada desde aquí.
  card_item_id uuid references public.study_items (id) on delete set null,
  created_at   timestamptz not null default now(),
  check (end_at > start_at)
);
create index highlights_upload on public.highlights (upload_id, page, start_at);
create index highlights_owner_course on public.highlights (owner_id, course_id, created_at desc);
create index highlights_course on public.highlights (course_id);
create index highlights_card on public.highlights (card_item_id);

alter table public.highlights enable row level security;
create policy highlights_select_own on public.highlights for select to authenticated using (owner_id = auth.uid());
create policy highlights_update_own on public.highlights for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy highlights_delete_own on public.highlights for delete to authenticated using (owner_id = auth.uid());
revoke all on public.highlights from anon, authenticated;
grant select, delete on public.highlights to authenticated;
grant update (kind, note) on public.highlights to authenticated;
grant select, insert, update, delete on public.highlights to service_role;

-- Página donde se quedó en cada archivo (sirve en el celular y en la computadora).
create table public.reading_positions (
  upload_id  uuid primary key references public.uploads (id) on delete cascade,
  owner_id   uuid not null references auth.users (id) on delete cascade,
  page       integer not null check (page >= 1),
  updated_at timestamptz not null default now()
);
create index reading_positions_owner on public.reading_positions (owner_id);
alter table public.reading_positions enable row level security;
create policy reading_positions_select_own on public.reading_positions for select to authenticated using (owner_id = auth.uid());
revoke all on public.reading_positions from anon, authenticated;
grant select on public.reading_positions to authenticated;
grant select, insert, update, delete on public.reading_positions to service_role;

-- EI404 archivo o página ajenos · EI422 datos inválidos · EI432 máximo de la cuenta.
-- Repetir el mismo fragmento devuelve el subrayado que ya existe, con el tipo nuevo.
create function public.create_highlight(p_upload_id uuid, p_page integer, p_start integer, p_end integer, p_kind text)
returns setof public.highlights
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_course uuid;
  v_content text;
  v_id uuid;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if p_kind is null or p_kind not in ('importante', 'dato', 'duda')
     or p_start is null or p_end is null or p_start < 0 or p_end <= p_start or p_end - p_start > 1500 then
    raise exception 'datos inválidos' using errcode = 'EI422';
  end if;
  select u.course_id, t.content into v_course, v_content
  from public.uploads u join public.upload_texts t on t.upload_id = u.id and t.page = p_page
  where u.id = p_upload_id and u.owner_id = v_owner and u.status = 'listo';
  if not found then raise exception 'página no encontrada' using errcode = 'EI404'; end if;
  if p_end > char_length(v_content) or btrim(substr(v_content, p_start + 1, p_end - p_start), E' \t\r\n') = '' then
    raise exception 'fragmento inválido' using errcode = 'EI422';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_owner::text, 10));
  update public.highlights h set kind = p_kind
  where h.owner_id = v_owner and h.upload_id = p_upload_id and h.page = p_page and h.start_at = p_start and h.end_at = p_end
  returning h.id into v_id;
  if v_id is null then
    if (select count(*) from public.highlights h where h.owner_id = v_owner) >= 10000 then
      raise exception 'máximo de subrayados' using errcode = 'EI432';
    end if;
    insert into public.highlights (owner_id, course_id, upload_id, page, start_at, end_at, kind, quote)
    values (v_owner, v_course, p_upload_id, p_page, p_start, p_end, p_kind, substr(v_content, p_start + 1, p_end - p_start))
    returning id into v_id;
  end if;
  return query select * from public.highlights h where h.id = v_id;
end $$;

-- Flashcard escrita por el estudiante a partir de su subrayado, con la cita literal. Sin IA.
create function public.save_highlight_card(p_highlight_id uuid, p_front text, p_back text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_front text := btrim(coalesce(p_front, ''), E' \t\r\n');
  v_back text := btrim(coalesce(p_back, ''), E' \t\r\n');
  v_h public.highlights;
  v_chunk record;
  v_item uuid;
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if char_length(v_front) not between 1 and 1600 or char_length(v_back) not between 1 and 1600 then
    raise exception 'datos inválidos' using errcode = 'EI422';
  end if;
  select * into v_h from public.highlights h where h.id = p_highlight_id and h.owner_id = v_owner for update;
  if not found then raise exception 'subrayado no encontrado' using errcode = 'EI404'; end if;
  if (select count(*) from public.study_items i where i.owner_id = v_owner and i.format = 'subrayado') >= 10000 then
    raise exception 'máximo de tarjetas' using errcode = 'EI432';
  end if;
  -- El trozo que contiene el fragmento; si queda partido entre dos, el primero de la página.
  select c.id, c.topic_id into v_chunk from public.chunks c
  where c.upload_id = v_h.upload_id and c.owner_id = v_owner and v_h.page between c.page_start and c.page_end
  order by (position(v_h.quote in c.content) > 0) desc, c.chunk_index limit 1;

  insert into public.study_items (owner_id, course_id, topic_id, type, format, origin, body, source_chunk_id,
                                  source_upload_id, source_page, source_quote)
  values (v_owner, v_h.course_id, v_chunk.topic_id, 'flashcard', 'subrayado', 'extraido',
          jsonb_build_object('front', v_front, 'back', v_back, 'options', '[]'::jsonb, 'solution_steps', '[]'::jsonb),
          v_chunk.id, v_h.upload_id, v_h.page, btrim(left(v_h.quote, 300), E' \t\r\n'))
  returning id into v_item;
  update public.highlights set card_item_id = v_item where id = v_h.id;
  return v_item;
end $$;

create function public.save_reading_position(p_upload_id uuid, p_page integer) returns void
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := auth.uid();
begin
  if v_owner is null then raise exception 'sin sesión' using errcode = 'EI401'; end if;
  if not exists (select 1 from public.uploads u where u.id = p_upload_id and u.owner_id = v_owner and u.status = 'listo') then
    raise exception 'archivo no encontrado' using errcode = 'EI404';
  end if;
  if p_page is null or p_page < 1 or p_page > (select coalesce(u.pages, 0) from public.uploads u where u.id = p_upload_id) then
    raise exception 'página inválida' using errcode = 'EI422';
  end if;
  insert into public.reading_positions (upload_id, owner_id, page) values (p_upload_id, v_owner, p_page)
  on conflict (upload_id) do update set page = excluded.page, updated_at = now();
end $$;

revoke all on function public.create_highlight(uuid, integer, integer, integer, text) from public, anon;
revoke all on function public.save_highlight_card(uuid, text, text) from public, anon;
revoke all on function public.save_reading_position(uuid, integer) from public, anon;
grant execute on function public.create_highlight(uuid, integer, integer, integer, text),
  public.save_highlight_card(uuid, text, text), public.save_reading_position(uuid, integer) to authenticated;
