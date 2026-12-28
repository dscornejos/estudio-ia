-- Revierte 20261228224500_tutor.sql. Borra las conversaciones con el tutor; las flashcards creadas
-- desde él se conservan. El consumo de tokens del tutor pasa a 'generate' para no perder el tope.
drop trigger tutor_messages_upload_gone on public.uploads;
drop function public.tutor_messages_upload_gone();
drop function public.tutor_search(uuid, uuid, text, text, integer);
drop function public.finish_tutor_message(uuid, integer, jsonb, text);
drop function public.tutor_reply_without_deleted(jsonb);
drop function public.claim_tutor_message();
drop function public.save_tutor_card(uuid);
drop function public.retry_tutor_message(uuid);
drop function public.ask_tutor(uuid, uuid, uuid, text, text);
drop table public.tutor_messages;
drop table public.tutor_threads;
update public.llm_usage set purpose = 'generate' where purpose = 'tutor';
alter table public.llm_usage drop constraint llm_usage_purpose_check;
alter table public.llm_usage add constraint llm_usage_purpose_check
  check (purpose in ('classify', 'generate', 'mock'));
