-- Revierte course_counts() de 20261229200000_escaneos_con_sello.sql. Las páginas por leer se quedan: ya son las correctas.
create or replace function public.course_counts() returns table (course_id uuid, reviews bigint, fresh bigint, cards bigint, materials bigint)
language sql stable security invoker set search_path = '' as $$
  select c.id, coalesce(s.reviews, 0), coalesce(s.fresh, 0), coalesce(s.cards, 0), coalesce(u.materials, 0)
  from public.courses c
  left join (select cs.course_id, count(*) as cards, count(*) filter (where cs.last_reviewed_at is null) as fresh,
                    count(*) filter (where cs.last_reviewed_at is not null and cs.due_at <= now()) as reviews
             from public.card_schedule cs group by cs.course_id) s on s.course_id = c.id
  left join (select up.course_id, count(*) as materials
             from public.uploads up where up.status = 'listo' and up.text_chars > 0 group by up.course_id) u on u.course_id = c.id;
$$;
