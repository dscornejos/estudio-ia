-- Revierte 20261228211500_seguridad.sql, salvo los permisos: volver a abrir claim_job() y las demás
-- funciones internas a anon sería reintroducir el fallo, así que las revocaciones se quedan.
-- El índice de duplicados original falla si hay un archivo en error con el mismo hash que otro: primero
-- se quita el hash de los que fallaron.
drop index public.reviews_item, public.study_items_course, public.study_items_topic, public.chunks_course,
  public.chunks_topic, public.uploads_course, public.topics_course, public.jobs_upload, public.jobs_course,
  public.study_plans_course, public.mock_exams_course, public.mock_exams_job, public.mock_attempts_exam,
  public.support_grants_upload;
drop function public.orphan_objects(text, integer);
drop trigger courses_limits on public.courses;
drop trigger uploads_limits on public.uploads;
drop function public.courses_limits();
drop function public.uploads_limits();
drop index public.uploads_owner_sha256;
update public.uploads set sha256 = null where status = 'error';
create unique index uploads_owner_sha256 on public.uploads (owner_id, sha256) where sha256 is not null;
drop trigger jobs_close_upload on public.jobs;
drop function public.jobs_close_upload();
