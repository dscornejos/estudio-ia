-- Revierte 20261229130000_tarjetas.sql. ATENCIÓN: borra las tarjetas creadas a mano e importadas (con sus
-- repasos) y las etiquetas: el esquema anterior no admite tarjetas sin cita.
drop function if exists public.card_tags(uuid);
drop function if exists public.search_cards(uuid, text, uuid, boolean, text, boolean, integer, integer, boolean);
drop function if exists public.fold_text(text);
drop function if exists public.bulk_cards(uuid, uuid[], text, uuid, text);
drop function if exists public.update_card(uuid, text, text, uuid, jsonb);
drop function if exists public.create_cards(uuid, text, jsonb);
drop function if exists public.clean_tags(jsonb);
delete from public.study_items where origin in ('propio', 'importado');
alter table public.study_items
  drop constraint study_items_source_check,
  add constraint study_items_check check (source_deleted or (source_upload_id is not null and source_quote is not null and source_page is not null)),
  drop constraint study_items_origin_check,
  add constraint study_items_origin_check check (origin in ('extraido', 'inspirado')),
  drop column tags,
  drop column edited_at;
