-- The Bunny video id of a lesson is for the server only: the API roles can
-- read every other column. Runs in one transaction that is rolled back.

begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

select ok(not has_column_privilege(r, 'public.lessons', 'bunny_video_id', 'select'), r || ' cannot read bunny_video_id')
  from unnest(array['anon', 'authenticated']) r;
select ok(has_column_privilege('service_role', 'public.lessons', 'bunny_video_id', 'select'), 'service_role can read bunny_video_id');
-- A column added later has to be granted (or listed here) on purpose.
select is(
  (select array_agg(attname::text order by attname) from pg_attribute
   where attrelid = 'public.lessons'::regclass and attnum > 0 and not attisdropped
     and not has_column_privilege(r, 'public.lessons', attname, 'select')),
  array['bunny_video_id'],
  r || ' can read every other lesson column'
) from unnest(array['anon', 'authenticated']) r;

insert into public.courses (id, slug, title, topic, status) values
  ('cccccccc-0000-0000-0000-000000000001', 'hide-ids', 'Hide ids', 'Test', 'published');
insert into public.lessons (course_id, position, title, bunny_video_id, status) values
  ('cccccccc-0000-0000-0000-000000000001', 1, 'Hidden', 'hide-1', 'published');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select is(
  (select title from public.lessons where course_id = 'cccccccc-0000-0000-0000-000000000001'),
  'Hidden', 'a learner still reads the lesson itself'
);
select throws_ok('select bunny_video_id from public.lessons', '42501', null, 'a learner asking for the id is refused');
reset role;

select * from finish();
rollback;
