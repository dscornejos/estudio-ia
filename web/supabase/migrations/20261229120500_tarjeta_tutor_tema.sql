-- Las flashcards guardadas desde el tutor quedaban sin tema (los trozos del material no lo llevan), así que
-- no contaban en «Cómo aprendes» ni en el dominio por tema. Ahora heredan el de la tarjeta o pregunta desde
-- la que se abrió la conversación; si no hay, el más frecuente de lo ya generado con esa misma página; y si
-- tampoco, el que se nombra en la tarjeta o en su cita. Con dudas se queda sin tema: uno equivocado confundiría más.
-- Reversión: supabase/rollbacks/20261229120500_tarjeta_tutor_tema.down.sql

create function public.tutor_card_topic(p_course_id uuid, p_from_item uuid, p_upload_id uuid, p_page integer, p_text text) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select i.topic_id from public.study_items i where i.id = p_from_item and i.course_id = p_course_id),
    (select i.topic_id from public.study_items i
     where i.course_id = p_course_id and i.source_upload_id = p_upload_id and i.source_page = p_page
       and i.topic_id is not null and not i.blocked
     group by i.topic_id order by count(*) desc, i.topic_id limit 1),
    (select t.id from public.topics t
     where t.course_id = p_course_id and char_length(t.name) >= 4 and position(lower(t.name) in lower(p_text)) > 0
     order by char_length(t.name) desc, t.id limit 1));
$$;
revoke all on function public.tutor_card_topic(uuid, uuid, uuid, integer, text) from public, anon, authenticated;

-- Igual que en 20261228224500_tutor.sql, salvo el tema.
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
  select m.id, m.reply, m.card_item_id, m.model, t.course_id, t.study_item_id into v_msg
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
  values (v_owner, v_msg.course_id,
          coalesce(v_chunk.topic_id, public.tutor_card_topic(v_msg.course_id, v_msg.study_item_id,
                                                             (v_cite ->> 'upload_id')::uuid, (v_cite ->> 'page')::integer,
                                                             concat_ws(' ', v_card ->> 'front', v_card ->> 'back', v_cite ->> 'quote'))),
          'flashcard', 'tutor', 'inspirado',
          jsonb_build_object('front', v_card ->> 'front', 'back', v_card ->> 'back',
                             'options', '[]'::jsonb, 'solution_steps', '[]'::jsonb),
          v_chunk.id, (v_cite ->> 'upload_id')::uuid, (v_cite ->> 'page')::integer, v_cite ->> 'quote', v_msg.model)
  returning id into v_item;
  update public.tutor_messages set card_item_id = v_item where id = p_message_id;
  return v_item;
end $$;
revoke all on function public.save_tutor_card(uuid) from public, anon;
grant execute on function public.save_tutor_card(uuid) to authenticated;

-- Las que ya se guardaron sin tema.
update public.study_items i
set topic_id = public.tutor_card_topic(i.course_id, t.study_item_id, i.source_upload_id, i.source_page,
                                       concat_ws(' ', i.body ->> 'front', i.body ->> 'back', i.source_quote))
from public.tutor_messages m join public.tutor_threads t on t.id = m.thread_id
where m.card_item_id = i.id and i.format = 'tutor' and i.topic_id is null;
