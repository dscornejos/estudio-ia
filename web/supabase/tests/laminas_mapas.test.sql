-- Tests de láminas y mapas conceptuales (20261229110000). Cuentas propias: Iris (bbbb…01) y Hugo (bbbb…02).
\set ON_ERROR_STOP 1
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('bbbbbbbb-0000-4000-8000-000000000001', 'iris.laminas@example.test',
   '{"display_name":"Iris","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'hugo.laminas@example.test',
   '{"display_name":"Hugo","age_confirmed_16":true,"terms_version":"2026-12","privacy_version":"2026-12"}');
insert into public.courses (id, owner_id, name) values
  ('bbbbbbbb-0000-4000-8000-000000000011', 'bbbbbbbb-0000-4000-8000-000000000001', 'Anatomía'),
  ('bbbbbbbb-0000-4000-8000-000000000012', 'bbbbbbbb-0000-4000-8000-000000000002', 'Derecho');
insert into public.topics (id, owner_id, course_id, name) values
  ('bbbbbbbb-0000-4000-8000-000000000021', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000011', 'Corazón'),
  ('bbbbbbbb-0000-4000-8000-000000000022', 'bbbbbbbb-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000012', 'Contratos');
insert into public.uploads (id, owner_id, course_id, file_name, object_key, bytes, kind, status) values
  ('bbbbbbbb-0000-4000-8000-000000000031', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000011', 'a.pdf', 'k-lam', 10, 'apuntes', 'listo');

do $$ begin
  assert not has_function_privilege('anon', 'public.create_diagram(uuid,uuid,uuid,integer,text,integer,integer,integer,jsonb)', 'execute'), 'anon crea láminas';
  assert not has_table_privilege('authenticated', 'public.diagrams', 'insert, delete'), 'láminas sin pasar por la cuota o el almacenamiento';
  assert not has_column_privilege('authenticated', 'public.diagrams', 'object_key', 'update')
     and not has_column_privilege('authenticated', 'public.diagrams', 'bytes', 'update'), 'se puede cambiar la imagen o su tamaño';
  assert not has_function_privilege('authenticated', 'public.storage_used(uuid)', 'execute'), 'storage_used quedó abierta';
end $$;

set role authenticated;
do $$
declare v_d public.diagrams; v_m uuid; v_used bigint; v_n integer;
  iris constant text := 'bbbbbbbb-0000-4000-8000-000000000001'; hugo constant text := 'bbbbbbbb-0000-4000-8000-000000000002';
  c constant uuid := 'bbbbbbbb-0000-4000-8000-000000000011'; t constant uuid := 'bbbbbbbb-0000-4000-8000-000000000021';
begin
  perform set_config('request.jwt.claim.sub', iris, false);
  v_d := public.create_diagram(c, t, 'bbbbbbbb-0000-4000-8000-000000000031', 2, ' Corazón ', 1000, 800, 600);
  assert v_d.object_key = iris || '/' || v_d.id and v_d.title = 'Corazón', 'fila mal creada';
  select used_bytes into v_used from public.my_storage();
  assert v_used = 1010, 'la lámina no cuenta para el espacio: ' || v_used;
  update public.diagrams set regions = '[{"id":"a","x":0.1,"y":0.1,"w":0.2,"h":0.1,"label":"Aorta"}]' where id = v_d.id;

  begin perform public.create_diagram(c, t, null, null, 'x', 3145729, 10, 10); raise exception 'aceptó una imagen enorme';
  exception when sqlstate 'EI422' then null; end;
  begin perform public.create_diagram(c, 'bbbbbbbb-0000-4000-8000-000000000022', null, null, 'x', 10, 10, 10); raise exception 'aceptó un tema ajeno';
  exception when sqlstate 'EI404' then null; end;
  begin update public.diagrams set regions = '{}' where id = v_d.id; raise exception 'aceptó regiones que no son lista';
  exception when check_violation then null; end;
  begin update public.diagrams set topic_id = 'bbbbbbbb-0000-4000-8000-000000000022' where id = v_d.id; raise exception 'pasó a un tema ajeno';
  exception when insufficient_privilege then null; end;

  insert into public.concept_maps (course_id, topic_id, title, nodes) values (c, t, 'Mapa', '[{"id":"a","text":"Corazón"}]') returning id into v_m;

  perform set_config('request.jwt.claim.sub', hugo, false);
  assert not exists (select 1 from public.diagrams) and not exists (select 1 from public.concept_maps), 'Hugo ve lo de Iris';
  update public.concept_maps set title = 'robado' where id = v_m; get diagnostics v_n = row_count;
  assert v_n = 0, 'Hugo cambió un mapa ajeno';
  delete from public.concept_maps where id = v_m; get diagnostics v_n = row_count;
  assert v_n = 0, 'Hugo borró un mapa ajeno';
  begin insert into public.concept_maps (course_id, title) values (c, 'x'); raise exception 'mapa en curso ajeno';
  exception when insufficient_privilege then null; end;
  begin perform public.create_diagram(c, null, null, null, 'x', 10, 10, 10); raise exception 'lámina en curso ajeno';
  exception when sqlstate 'EI404' then null; end;
  perform set_config('x.lam', v_d.object_key, false);
end $$;
reset role;

-- Al borrar el archivo se va la lámina, y su imagen queda para la limpieza.
insert into storage.objects (bucket_id, name, created_at) values ('laminas', current_setting('x.lam'), now() - interval '2 hours');
do $$ begin
  assert not exists (select 1 from public.orphan_objects('laminas')), 'marcó como huérfana una imagen en uso';
  delete from public.uploads where id = 'bbbbbbbb-0000-4000-8000-000000000031';
  assert not exists (select 1 from public.diagrams where owner_id = 'bbbbbbbb-0000-4000-8000-000000000001'), 'la lámina sobrevivió a su archivo';
  assert (select array_agg(o) from public.orphan_objects('laminas') o) = array[current_setting('x.lam')], 'la imagen no se limpia';
end $$;
delete from storage.objects where bucket_id = 'laminas';
