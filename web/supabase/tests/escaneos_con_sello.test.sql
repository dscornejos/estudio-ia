-- Escaneos antiguos con sello o número de página: vuelven a la lista de páginas por leer (20261229200000).
insert into auth.users (id, email, raw_user_meta_data) values
  ('98989898-9999-4999-8999-999999999991', 'sello@example.com', '{"display_name":"S","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');
insert into public.courses (id, owner_id, name) values ('98989898-0000-4000-8000-000000000001', '98989898-9999-4999-8999-999999999991', 'Sellos');
insert into public.uploads (id, owner_id, course_id, file_name, object_key, bytes, kind, status, pages, ocr_pages, ocr_todo)
select ('98989898-0000-4000-8000-00000000001' || n)::uuid, '98989898-9999-4999-8999-999999999991', '98989898-0000-4000-8000-000000000001', n || '.pdf', 'sello/' || n, 10, 'apuntes', 'listo', 3, o, t
from (values (1, 3, '{2}'::integer[]), (2, 2, '{}'), (3, 0, '{}'), (4, 1, '{3}')) v(n, o, t);
insert into public.upload_texts (upload_id, page, owner_id, content, source)
select ('98989898-0000-4000-8000-00000000001' || n)::uuid, p, '98989898-9999-4999-8999-999999999991', c, 'text'
from (values (1, 1, 'CamScanner'), (1, 3, 'CamScanner'),                                             -- todo sello
             (2, 1, 'Una página con texto de verdad, larga.'), (2, 2, ' 2 '), (2, 3, '3'),           -- sin nada en cola
             (3, 1, 'Corto'), (3, 2, 'Diapositiva'), (3, 3, 'Fin'),                                   -- nunca tuvo páginas por leer
             (4, 1, 'Una página con texto de verdad, larga.'), (4, 2, '2')) v(n, p, c);               -- ya se leyó: la 2 estaba en blanco
insert into public.jobs (owner_id, kind, upload_id, params, status)
select '98989898-9999-4999-8999-999999999991', 'ocr', ('98989898-0000-4000-8000-00000000001' || n)::uuid, '{"engine":"local"}', s
from (values (1, 'pendiente'), (4, 'hecho')) v(n, s);

\ir ../migrations/20261229200000_escaneos_con_sello.sql

do $$ begin
  assert (select array_agg(ocr_todo::text || ocr_pages order by file_name) from public.uploads where course_id = '98989898-0000-4000-8000-000000000001')
    = array['{1,2,3}3', '{2,3}2', '{}0', '{3}1'];
  assert (select array_agg(u.file_name || j.status order by u.file_name) from public.jobs j join public.uploads u on u.id = j.upload_id
          where j.kind = 'ocr' and u.course_id = '98989898-0000-4000-8000-000000000001') = array['1.pdfpendiente', '2.pdfpendiente', '4.pdfhecho'];
end $$;

-- Inicio: el escaneo solo con sello (1) no cuenta; los otros tres sí.
update public.uploads set text_chars = 20 where course_id = '98989898-0000-4000-8000-000000000001';
do $$ begin
  assert (select materials from public.course_counts() where course_id = '98989898-0000-4000-8000-000000000001') = 3;
end $$;
delete from auth.users where id = '98989898-9999-4999-8999-999999999991';
