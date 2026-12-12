-- Moves a video (lesson) to another course in one transaction: it goes to the
-- end of the new course, stops being a free preview (the new course may have
-- its own), its attached resources move with it, and the old course's videos
-- are renumbered 1..n. Watch progress and saved items follow the lesson id.
create function public.move_lesson(p_lesson_id uuid, p_course_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_old_course_id uuid;
begin
  select course_id into v_old_course_id from public.lessons where id = p_lesson_id for update;
  if v_old_course_id is null then
    raise exception 'Lesson not found';
  end if;
  if v_old_course_id = p_course_id then
    return;
  end if;
  perform 1 from public.courses where id = p_course_id for update;
  if not found then
    raise exception 'Course not found';
  end if;

  update public.lessons
  set course_id = p_course_id,
      is_free_preview = false,
      position = coalesce((select max(position) from public.lessons where course_id = p_course_id), 0) + 1
  where id = p_lesson_id;

  update public.resources set course_id = p_course_id where lesson_id = p_lesson_id;

  update public.lessons l
  set position = n.rn
  from (
    select id, row_number() over (order by position, id)::int as rn
    from public.lessons
    where course_id = v_old_course_id
  ) n
  where l.id = n.id and l.position <> n.rn;
end;
$$;

revoke execute on function public.move_lesson(uuid, uuid) from public, anon, authenticated;
grant  execute on function public.move_lesson(uuid, uuid) to service_role;
