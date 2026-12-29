-- Se pierden los cierres de examen y el tiempo elegido por curso. Las fechas de examen se conservan.
drop function public.exam_state(uuid);
drop function public.close_exam(uuid, text, numeric, numeric, text, uuid[]);
drop table public.exam_results;
drop trigger courses_exam_since on public.courses;
drop function public.set_exam_since();
alter table public.courses drop column exam_minutes, drop column exam_days, drop column exam_since;
