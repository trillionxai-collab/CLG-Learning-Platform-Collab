-- move_lesson: a video moves to the end of another course with its attached
-- resources, loses its free preview, and the old course is renumbered.
-- Rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into public.courses (id, slug, title, topic, status) values
  ('eeeeeeee-0000-0000-0000-0000000000a1', 'move-from', 'Move From', 'Test', 'draft'),
  ('eeeeeeee-0000-0000-0000-0000000000a2', 'move-to', 'Move To', 'Test', 'draft');
insert into public.lessons (id, course_id, title, bunny_video_id, position, is_free_preview) values
  ('ffffffff-0000-0000-0000-0000000000b1', 'eeeeeeee-0000-0000-0000-0000000000a1', 'One', 'mv-1', 1, false),
  ('ffffffff-0000-0000-0000-0000000000b2', 'eeeeeeee-0000-0000-0000-0000000000a1', 'Two', 'mv-2', 2, true),
  ('ffffffff-0000-0000-0000-0000000000b3', 'eeeeeeee-0000-0000-0000-0000000000a1', 'Three', 'mv-3', 3, false),
  ('ffffffff-0000-0000-0000-0000000000b4', 'eeeeeeee-0000-0000-0000-0000000000a2', 'Other', 'mv-4', 1, true);
insert into public.resources (id, course_id, lesson_id, title, type, file_path, file_name, size_bytes) values
  ('aaaaaaaa-0000-0000-0000-0000000000c1', 'eeeeeeee-0000-0000-0000-0000000000a1', 'ffffffff-0000-0000-0000-0000000000b2', 'Attached', 'pdf', 'x/a.pdf', 'a.pdf', 1),
  ('aaaaaaaa-0000-0000-0000-0000000000c2', 'eeeeeeee-0000-0000-0000-0000000000a1', null, 'Course-wide', 'pdf', 'x/b.pdf', 'b.pdf', 1);

select lives_ok(
  $$ select public.move_lesson('ffffffff-0000-0000-0000-0000000000b2', 'eeeeeeee-0000-0000-0000-0000000000a2') $$,
  'a free-preview video moves to a course that has its own free preview'
);
select is(
  (select row(course_id, position, is_free_preview)::text from public.lessons where id = 'ffffffff-0000-0000-0000-0000000000b2'),
  row('eeeeeeee-0000-0000-0000-0000000000a2'::uuid, 2, false)::text,
  'it is last in the new course and no longer a free preview'
);
select ok(
  (select is_free_preview from public.lessons where id = 'ffffffff-0000-0000-0000-0000000000b4'),
  'the new course keeps its own free preview'
);
select is(
  (select array_agg(title order by position) from public.lessons where course_id = 'eeeeeeee-0000-0000-0000-0000000000a1'),
  array['One', 'Three'],
  'the old course keeps its order'
);
select is(
  (select array_agg(position order by position) from public.lessons where course_id = 'eeeeeeee-0000-0000-0000-0000000000a1'),
  array[1, 2],
  'and is renumbered 1..n'
);
select is(
  (select course_id from public.resources where id = 'aaaaaaaa-0000-0000-0000-0000000000c1'),
  'eeeeeeee-0000-0000-0000-0000000000a2'::uuid,
  'its attached resource moves with it'
);
select is(
  (select course_id from public.resources where id = 'aaaaaaaa-0000-0000-0000-0000000000c2'),
  'eeeeeeee-0000-0000-0000-0000000000a1'::uuid,
  'a course-wide resource stays'
);
select throws_ok(
  $$ select public.move_lesson('ffffffff-0000-0000-0000-0000000000b1', 'eeeeeeee-0000-0000-0000-0000000000ff') $$,
  'Course not found'
);

select * from finish();
rollback;
