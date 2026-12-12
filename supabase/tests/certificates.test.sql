-- Certificates outlive their course: deleting a course keeps every
-- certificate (snapshot title, lesson count, length) with course_id null,
-- and the admin activity feed still names it. Rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, instance_id, aud, role, email) values
  ('dddddddd-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cert.owner@test.local');
update public.profiles set full_name = 'Cert Owner' where id = 'dddddddd-0000-0000-0000-000000000001';

insert into public.courses (id, slug, title, topic, status) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'doomed-course', 'Doomed Course', 'Test', 'draft');
insert into public.certificates
  (user_id, course_id, credential_id, name_on_certificate, course_title, lesson_count, duration_seconds)
values
  ('dddddddd-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', 'CL-CERT-TEST-000001', 'Cert Owner', 'Doomed Course', 4, 1200);

select lives_ok(
  $$ delete from public.courses where id = 'eeeeeeee-0000-0000-0000-000000000001' $$,
  'a course with a certificate can be deleted'
);
select is(
  (select count(*)::int from public.certificates where credential_id = 'CL-CERT-TEST-000001'),
  1,
  'the certificate is kept'
);
select is(
  (select course_id from public.certificates where credential_id = 'CL-CERT-TEST-000001'),
  null,
  'it no longer points at the deleted course'
);
select is(
  (select row(course_title, lesson_count, duration_seconds)::text from public.certificates where credential_id = 'CL-CERT-TEST-000001'),
  row('Doomed Course', 4, 1200)::text,
  'it keeps its snapshot'
);
select ok(
  exists (select 1 from public.admin_recent_activity(50) where text = 'earned the Doomed Course certificate'),
  'the activity feed still names the certificate'
);

select * from finish();
rollback;
