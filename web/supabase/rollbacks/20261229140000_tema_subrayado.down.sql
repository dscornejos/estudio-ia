-- Vuelve a la función de 20261229120000_lector.sql. Los temas ya asignados se conservan.
create or replace function public.save_highlight_card(p_highlight_id uuid, p_front text, p_back text) returns uuid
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
