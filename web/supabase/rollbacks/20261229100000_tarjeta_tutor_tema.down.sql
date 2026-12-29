-- Revierte 20261229100000_tarjeta_tutor_tema.sql. Las tarjetas que ya recibieron tema lo conservan.
create or replace function public.save_tutor_card(p_message_id uuid) returns uuid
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
revoke all on function public.save_tutor_card(uuid) from public, anon;
grant execute on function public.save_tutor_card(uuid) to authenticated;
drop function if exists public.tutor_card_topic(uuid, uuid, uuid, integer, text);
