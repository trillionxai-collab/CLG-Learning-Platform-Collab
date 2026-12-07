-- Admin content (AD2): library numbers, free-preview switch and lesson reorder.
-- Server code only (service role). Not security definer: the service role
-- already bypasses RLS, and nobody else may execute them.

-- Per lesson "views" and per course "enrolled", one row each (0 when none).
-- views: learners with a lesson_progress row for the lesson.
-- enrolled: learners with any progress on a published lesson of the course,
-- the same definition as admin_top_courses.learners.
create function public.admin_content_stats()
returns table (kind text, id uuid, total int)
language sql
stable
set search_path = ''
as $$
  select 'lesson'::text, l.id, count(lp.user_id)::int
  from public.lessons l
  left join public.lesson_progress lp on lp.lesson_id = l.id
  group by l.id
  union all
  select 'course'::text, c.id, coalesce(e.learners, 0)::int
  from public.courses c
  left join (
    select l.course_id, count(distinct lp.user_id) as learners
    from public.lesson_progress lp
    join public.lessons l on l.id = lp.lesson_id and l.status = 'published'
    group by l.course_id
  ) e on e.course_id = c.id;
$$;

-- Turns a lesson's free preview on or off. Turning it on clears the mark on
-- the course's other lessons first, in the same transaction (a function runs
-- in one), because the one-per-course unique index would reject setting the
-- new mark before clearing the old one.
create function public.set_lesson_free_preview(p_lesson_id uuid, p_enabled boolean)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_course_id uuid;
begin
  select course_id into v_course_id from public.lessons where id = p_lesson_id;
  if v_course_id is null then
    raise exception 'Lesson not found';
  end if;
  if p_enabled then
    update public.lessons
    set is_free_preview = false
    where course_id = v_course_id and is_free_preview and id <> p_lesson_id;
  end if;
  update public.lessons set is_free_preview = p_enabled where id = p_lesson_id;
end;
$$;

-- Renumbers a course's lessons 1..n in the given order. The list must be
-- exactly the course's lessons, each once.
create function public.reorder_lessons(p_course_id uuid, p_ordered_ids uuid[])
returns void
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(cardinality(p_ordered_ids), 0) <> (select count(*) from public.lessons where course_id = p_course_id)
     or (select count(distinct x) from unnest(p_ordered_ids) x) <> cardinality(p_ordered_ids)
     or exists (
       select 1 from unnest(p_ordered_ids) x
       where not exists (select 1 from public.lessons l where l.id = x and l.course_id = p_course_id)
     )
  then
    raise exception 'The lesson list does not match the course';
  end if;

  update public.lessons l
  set position = o.ord
  from unnest(p_ordered_ids) with ordinality as o(id, ord)
  where l.id = o.id;
end;
$$;

-- Supabase grants execute on new public functions to anon and authenticated
-- by default, so revoke from them explicitly.
revoke execute on function public.admin_content_stats() from public, anon, authenticated;
grant  execute on function public.admin_content_stats() to service_role;

revoke execute on function public.set_lesson_free_preview(uuid, boolean) from public, anon, authenticated;
grant  execute on function public.set_lesson_free_preview(uuid, boolean) to service_role;

revoke execute on function public.reorder_lessons(uuid, uuid[]) from public, anon, authenticated;
grant  execute on function public.reorder_lessons(uuid, uuid[]) to service_role;
