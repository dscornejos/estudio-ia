-- Escaneos subidos antes de que existiera la lectura de imágenes: si la página tenía un sello («CamScanner») o un
-- número, ese texto suelto se guardó y 20261229190000 la dio por leída. El escaneo quedaba «Listo» sin leerse.
-- Entonces se marcaba como imagen toda página con menos de 20 caracteres visibles: se usa la misma regla.
-- Solo archivos cuya lectura no ha empezado, para no repetir una página que ya se leyó y estaba en blanco.
-- Reversión: supabase/rollbacks/20261229200000_escaneos_con_sello.down.sql

update public.uploads u set ocr_todo = t.pages, ocr_pages = cardinality(t.pages)
from (
  select x.id, array(
    select n from generate_series(1, x.pages) n
    where not exists (select 1 from public.upload_texts p where p.upload_id = x.id and p.page = n
                        and char_length(regexp_replace(p.content, '\s', '', 'g')) >= 20)
    order by n) as pages
  from public.uploads x
  where x.status = 'listo' and x.ocr_pages > 0 and x.pages > 0
    and not exists (select 1 from public.jobs j where j.upload_id = x.id and j.kind = 'ocr'
                      and (j.status <> 'pendiente' or j.result is not null))) t
where u.id = t.id and u.ocr_todo is distinct from t.pages;

insert into public.jobs (owner_id, kind, upload_id, params)
select u.owner_id, 'ocr', u.id, '{"engine":"local"}' from public.uploads u
where u.status = 'listo' and cardinality(u.ocr_todo) > 0
  and not exists (select 1 from public.jobs j where j.upload_id = u.id and j.kind = 'ocr')
on conflict do nothing;

-- Inicio: con todas las páginas por leer, el sello solo no cuenta como material para estudiar.
create or replace function public.course_counts() returns table (course_id uuid, reviews bigint, fresh bigint, cards bigint, materials bigint)
language sql stable security invoker set search_path = '' as $$
  select c.id, coalesce(s.reviews, 0), coalesce(s.fresh, 0), coalesce(s.cards, 0), coalesce(u.materials, 0)
  from public.courses c
  left join (select cs.course_id, count(*) as cards, count(*) filter (where cs.last_reviewed_at is null) as fresh,
                    count(*) filter (where cs.last_reviewed_at is not null and cs.due_at <= now()) as reviews
             from public.card_schedule cs group by cs.course_id) s on s.course_id = c.id
  left join (select up.course_id, count(*) as materials
             from public.uploads up where up.status = 'listo' and up.text_chars > 0
               and not (coalesce(up.pages, 0) > 0 and coalesce(up.ocr_pages, 0) >= up.pages) group by up.course_id) u on u.course_id = c.id;
$$;
