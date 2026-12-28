-- Revierte 20261228214500_practica.sql. Se pierde el registro de práctica y el cuaderno de errores.
drop function if exists public.enqueue_practice(uuid, text, jsonb);
drop function if exists public.create_bank_mock(uuid, text, integer);
drop function if exists public.grade_open_answer(uuid, uuid, numeric);
drop trigger if exists mock_attempts_log_answers on public.mock_attempts;
drop function if exists public.log_mock_answers();
drop function if exists public.record_practice(uuid, text, numeric);
drop view if exists public.topic_strength;
drop view if exists public.error_notebook;
drop table if exists public.practice_answers;
