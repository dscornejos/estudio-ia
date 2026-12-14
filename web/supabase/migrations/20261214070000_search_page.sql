-- FU-03 · search_chunks devuelve la página exacta del resultado (match_page): la primera página
-- del trozo cuyo texto contiene la consulta. Un trozo puede agrupar varias páginas cortas.
-- Reversión: supabase/rollbacks/20261214070000_search_page.down.sql

drop function public.search_chunks(uuid, text, integer);

create function public.search_chunks(p_course_id uuid, p_query text, p_limit integer default 20)
returns table (chunk_id uuid, upload_id uuid, page_start integer, page_end integer, match_page integer,
               rank real, snippet text)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.upload_id, c.page_start, c.page_end,
         coalesce((
           select min(t.page) from public.upload_texts t
           where t.upload_id = c.upload_id and t.page between c.page_start and c.page_end
             and to_tsvector('spanish', t.content) @@ q), c.page_start) as match_page,
         ts_rank(c.fts, q) as rank,
         ts_headline('spanish', c.content, q, 'MaxFragments=2, MaxWords=30, MinWords=8, StartSel=, StopSel=')
  from public.chunks c, websearch_to_tsquery('spanish', p_query) q
  where c.course_id = p_course_id and c.owner_id = auth.uid() and c.fts @@ q
  order by rank desc, c.upload_id, c.chunk_index
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

revoke all on function public.search_chunks(uuid, text, integer) from public;
grant execute on function public.search_chunks(uuid, text, integer) to authenticated;
