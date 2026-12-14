-- Revierte 20261214050000_llm_usage.sql (borra el historial de consumo de tokens).
drop function if exists public.llm_tokens_this_month();
drop table if exists public.llm_usage;
