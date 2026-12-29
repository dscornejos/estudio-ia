-- Revierte 20261229120000_lector.sql. Borra subrayados, notas y página de lectura; las flashcards creadas
-- desde un subrayado se conservan.
drop function if exists public.save_reading_position(uuid, integer);
drop function if exists public.save_highlight_card(uuid, text, text);
drop function if exists public.create_highlight(uuid, integer, integer, integer, text);
drop table if exists public.reading_positions;
drop table if exists public.highlights;
