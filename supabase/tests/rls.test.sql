-- RLS, functions, triggers, constraints and buckets for the Phase 1 schema.
-- Runs in one transaction that is rolled back. Fixtures use their own users
-- and courses; only the token-hook test reads the seeded admin.
--
-- Acting as a user: `set local role authenticated` plus the JWT claims that
-- auth.uid() reads. `reset role` goes back to postgres.

begin;
create extension if not exists pgtap with schema extensions;
select plan(179);

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres)
-- ---------------------------------------------------------------------------

-- Learner A, learner B, admin T. Mixed-case email checks lower-casing.
insert into auth.users (id, instance_id, aud, role, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'Learner.A@Example.COM'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'learner.b@example.com'),
  ('aaaaaaaa-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin.t@example.com');

update public.profiles set role = 'admin' where id = 'aaaaaaaa-0000-0000-0000-000000000003';
update public.profiles set full_name = 'Learner B' where id = 'aaaaaaaa-0000-0000-0000-000000000002';
update public.profiles set full_name = 'Learner A' where id = 'aaaaaaaa-0000-0000-0000-000000000001';

-- Course P is published, course D is draft.
insert into public.courses (id, slug, title, topic, status) values
  ('cccccccc-0000-0000-0000-000000000001', 'test-published', 'Published', 'Test', 'published'),
  ('cccccccc-0000-0000-0000-000000000002', 'test-draft', 'Draft', 'Test', 'draft');

-- P1 published, P2 published, P3 draft (inside P); D1 published (inside D).
insert into public.lessons (id, course_id, position, title, bunny_video_id, status, is_free_preview) values
  ('11111111-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 1, 'P1', 'test-p1', 'published', true),
  ('11111111-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000001', 2, 'P2', 'test-p2', 'published', false),
  ('11111111-0000-0000-0000-000000000003', 'cccccccc-0000-0000-0000-000000000001', 3, 'P3', 'test-p3', 'draft', false),
  ('11111111-0000-0000-0000-000000000004', 'cccccccc-0000-0000-0000-000000000002', 1, 'D1', 'test-d1', 'published', false);

-- Resources: published in P, published in D, published standalone, draft standalone.
insert into public.resources (id, course_id, title, type, file_path, file_name, size_bytes, status) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 'R-P', 'pdf', 'r/p.pdf', 'p.pdf', 10, 'published'),
  ('eeeeeeee-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000002', 'R-D', 'pdf', 'r/d.pdf', 'd.pdf', 10, 'published'),
  ('eeeeeeee-0000-0000-0000-000000000003', null, 'R-S', 'pdf', 'r/s.pdf', 's.pdf', 10, 'published'),
  ('eeeeeeee-0000-0000-0000-000000000004', null, 'R-X', 'pdf', 'r/x.pdf', 'x.pdf', 10, 'draft');

-- Learner B's private data.
insert into public.lesson_progress (user_id, lesson_id, watched_until) values
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', 30);
insert into public.saved_items (user_id, course_id) values
  ('aaaaaaaa-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000001');
insert into public.purchases (user_id, razorpay_order_id, amount_paise) values
  ('aaaaaaaa-0000-0000-0000-000000000002', 'order_test_b', 99900);
insert into public.certificates (user_id, course_id, credential_id, name_on_certificate, course_title, lesson_count, duration_seconds) values
  ('aaaaaaaa-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000001', 'TEST-CERT-B', 'Learner B', 'Published', 2, 600);

-- Learner A owns one purchase row (created, not paid).
insert into public.purchases (user_id, razorpay_order_id, amount_paise) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'order_test_a1', 99900);

-- ---------------------------------------------------------------------------
-- Profiles and email
-- ---------------------------------------------------------------------------

select is(
  (select email from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  'learner.a@example.com',
  'new auth user gets a profile with the lower-cased email'
);
select is(
  (select role from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  'learner',
  'new profile defaults to role learner'
);

update auth.users set email = 'New.Email@Example.com' where id = 'aaaaaaaa-0000-0000-0000-000000000002';
select is(
  (select email from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  'new.email@example.com',
  'changing auth.users.email updates profiles.email (lower-cased)'
);

-- ---------------------------------------------------------------------------
-- Anonymous visibility
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select is((select count(*)::int from public.courses), 0, 'anon selects 0 courses');
select is((select count(*)::int from public.lessons), 0, 'anon selects 0 lessons');
select is((select count(*)::int from public.resources), 0, 'anon selects 0 resources');
reset role;

-- ---------------------------------------------------------------------------
-- Learner A: visibility
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
set local role authenticated;

select is((select count(*)::int from public.courses where status = 'draft'), 0, 'learner sees no draft courses');
select results_eq(
  $$ select slug from public.courses where id in ('cccccccc-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000002') $$,
  $$ values ('test-published') $$,
  'learner sees the published course only'
);
select results_eq(
  $$ select title from public.lessons where id::text like '11111111-%' order by title $$,
  $$ values ('P1'), ('P2') $$,
  'learner sees only published lessons inside published courses'
);
select results_eq(
  $$ select title from public.resources where id::text like 'eeeeeeee-%' order by title $$,
  $$ values ('R-P'), ('R-S') $$,
  'learner sees published resources whose course (if any) is published'
);

select is((select count(*)::int from public.profiles), 1, 'learner sees only their own profile');

-- ---------------------------------------------------------------------------
-- Learner A: other users' data
-- ---------------------------------------------------------------------------

select is((select count(*)::int from public.lesson_progress where user_id = 'aaaaaaaa-0000-0000-0000-000000000002'), 0, 'learner cannot see another user''s lesson_progress');
select is((select count(*)::int from public.saved_items where user_id = 'aaaaaaaa-0000-0000-0000-000000000002'), 0, 'learner cannot see another user''s saved_items');
select is((select count(*)::int from public.purchases where user_id = 'aaaaaaaa-0000-0000-0000-000000000002'), 0, 'learner cannot see another user''s purchases');
select is((select count(*)::int from public.certificates where user_id = 'aaaaaaaa-0000-0000-0000-000000000002'), 0, 'learner cannot see another user''s certificates');
select is((select count(*)::int from public.purchases), 1, 'learner sees their own purchase');

update public.profiles set full_name = 'hacked' where id = 'aaaaaaaa-0000-0000-0000-000000000002';
reset role;
select is(
  (select full_name from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  'Learner B',
  'learner cannot update another learner''s profile'
);

-- ---------------------------------------------------------------------------
-- Learner A: forbidden writes
-- ---------------------------------------------------------------------------

set local role authenticated;

select throws_ok(
  $$ insert into public.purchases (user_id, razorpay_order_id, amount_paise, status) values ('aaaaaaaa-0000-0000-0000-000000000001', 'order_forged', 100, 'paid') $$,
  '42501', null, 'learner cannot insert into purchases'
);
select throws_ok(
  $$ update public.purchases set status = 'paid' where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  '42501', null, 'learner cannot update purchases'
);
select throws_ok(
  $$ insert into public.certificates (user_id, course_id, credential_id, name_on_certificate) values ('aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 'FORGED', 'A') $$,
  '42501', null, 'learner cannot insert into certificates'
);
select throws_ok(
  $$ update public.certificates set name_on_certificate = 'x' $$,
  '42501', null, 'learner cannot update certificates'
);
select throws_ok(
  $$ insert into public.lesson_progress (user_id, lesson_id, completed_at) values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now()) $$,
  '42501', null, 'learner cannot insert into lesson_progress'
);
select throws_ok(
  $$ update public.lesson_progress set completed_at = now() $$,
  '42501', null, 'learner cannot update lesson_progress'
);
select throws_ok(
  $$ delete from public.purchases $$,
  '42501', null, 'learner cannot delete purchases'
);
select throws_ok(
  $$ update public.profiles set role = 'admin' where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  '42501', null, 'learner cannot update profiles.role'
);
select throws_ok(
  $$ update public.profiles set phone = '+919876543210' where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  '42501', null, 'learner cannot update profiles.phone'
);
select throws_ok(
  $$ update public.profiles set signup_completed_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  '42501', null, 'learner cannot update profiles.signup_completed_at'
);
select throws_ok(
  $$ update public.profiles set email = 'x@example.com' where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  '42501', null, 'learner cannot update profiles.email'
);
select throws_ok(
  $$ insert into public.courses (slug, title, topic) values ('learner-course', 'x', 'x') $$,
  '42501', null, 'learner cannot insert courses'
);

update public.courses set title = 'hacked' where id = 'cccccccc-0000-0000-0000-000000000001';
update public.profiles
  set full_name = 'Learner A Renamed', avatar_path = 'aaaaaaaa-0000-0000-0000-000000000001/a.png', lesson_reminders = false
  where id = 'aaaaaaaa-0000-0000-0000-000000000001';

-- saved_items: own insert/delete only.
select lives_ok(
  $$ insert into public.saved_items (user_id, lesson_id) values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001') $$,
  'learner can save a lesson for themselves'
);
select throws_ok(
  $$ insert into public.saved_items (user_id, lesson_id) values ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000002') $$,
  '42501', null, 'learner cannot save items for another user'
);
select throws_ok(
  $$ insert into public.saved_items (user_id, course_id, lesson_id) values ('aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002') $$,
  '23514', null, 'a saved item references exactly one of course or lesson'
);
delete from public.saved_items where user_id = 'aaaaaaaa-0000-0000-0000-000000000002';

select is((select public.has_platform_access()), false, 'has_platform_access() is false for an unpaid learner');
select is((select public.is_admin()), false, 'is_admin() is false for a learner');

reset role;

select is(
  (select title from public.courses where id = 'cccccccc-0000-0000-0000-000000000001'),
  'Published',
  'learner cannot update courses'
);
select is(
  (select full_name from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  'Learner A Renamed',
  'learner can update their own full_name'
);
select is(
  (select lesson_reminders from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  false,
  'learner can update their own lesson_reminders'
);
select is(
  (select count(*)::int from public.saved_items where user_id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  1,
  'learner cannot delete another user''s saved_items'
);

-- ---------------------------------------------------------------------------
-- Access checks
-- ---------------------------------------------------------------------------

insert into public.purchases (user_id, razorpay_order_id, amount_paise, status, paid_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'order_test_a_paid', 99900, 'paid', now());

set local role authenticated;
select is((select public.has_platform_access()), true, 'has_platform_access() is true after a paid purchase');
reset role;

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000003","role":"authenticated"}', true);
set local role authenticated;
select is((select public.has_platform_access()), true, 'has_platform_access() is true for an admin');
select is((select public.is_admin()), true, 'is_admin() is true for an admin');

-- ---------------------------------------------------------------------------
-- Admin
-- ---------------------------------------------------------------------------

select ok((select count(*) from public.courses where status = 'draft') >= 1, 'admin sees draft courses');
select is((select count(*)::int from public.lessons where id::text like '11111111-%'), 4, 'admin sees all lessons');
select is((select count(*)::int from public.resources where id::text like 'eeeeeeee-%'), 4, 'admin sees all resources');
select ok((select count(*) from public.profiles) >= 3, 'admin sees all profiles');
select ok((select count(*) from public.purchases) >= 3, 'admin sees all purchases');
select is((select count(*)::int from public.lesson_progress where user_id = 'aaaaaaaa-0000-0000-0000-000000000002'), 1, 'admin sees all lesson_progress');
select is((select count(*)::int from public.saved_items where user_id = 'aaaaaaaa-0000-0000-0000-000000000002'), 1, 'admin sees all saved_items');
select is((select count(*)::int from public.certificates where user_id = 'aaaaaaaa-0000-0000-0000-000000000002'), 1, 'admin sees all certificates');

select lives_ok(
  $$ insert into public.courses (id, slug, title, topic) values ('cccccccc-0000-0000-0000-000000000009', 'admin-course', 'Admin course', 'Test') $$,
  'admin can insert courses'
);
select lives_ok(
  $$ insert into public.lessons (course_id, position, title, bunny_video_id) values ('cccccccc-0000-0000-0000-000000000009', 1, 'A1', 'test-admin-1') $$,
  'admin can insert lessons'
);
select lives_ok(
  $$ insert into public.resources (title, type, file_path, file_name, size_bytes) values ('Admin res', 'audio', 'r/a.mp3', 'a.mp3', 1000) $$,
  'admin can insert resources'
);
select results_eq(
  $$ update public.courses set title = 'Draft renamed' where id = 'cccccccc-0000-0000-0000-000000000002' returning title $$,
  $$ values ('Draft renamed') $$,
  'admin can update courses'
);
select results_eq(
  $$ update public.lessons set title = 'P3 renamed' where id = '11111111-0000-0000-0000-000000000003' returning title $$,
  $$ values ('P3 renamed') $$,
  'admin can update lessons'
);
select results_eq(
  $$ delete from public.resources where id = 'eeeeeeee-0000-0000-0000-000000000004' returning title $$,
  $$ values ('R-X') $$,
  'admin can delete resources'
);
select results_eq(
  $$ delete from public.courses where id = 'cccccccc-0000-0000-0000-000000000009' returning slug $$,
  $$ values ('admin-course') $$,
  'admin can delete courses'
);
select throws_ok(
  $$ update public.purchases set status = 'paid' $$,
  '42501', null, 'admin cannot write purchases from the client'
);

reset role;

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------

update public.courses set updated_at = '2000-01-01' where id = 'cccccccc-0000-0000-0000-000000000001';
select is(
  (select updated_at from public.courses where id = 'cccccccc-0000-0000-0000-000000000001'),
  now(),
  'updating a course sets updated_at = now()'
);
update public.lessons set title = 'P1 again' where id = '11111111-0000-0000-0000-000000000001';
select is(
  (select updated_at from public.lessons where id = '11111111-0000-0000-0000-000000000001'),
  now(),
  'updating a lesson sets updated_at = now()'
);

-- ---------------------------------------------------------------------------
-- Constraints
-- ---------------------------------------------------------------------------

select throws_ok(
  $$ insert into public.lessons (course_id, position, title, bunny_video_id, is_free_preview) values ('cccccccc-0000-0000-0000-000000000001', 9, 'P9', 'test-p9', true) $$,
  '23505', null, 'a second free-preview lesson in the same course fails'
);
select throws_ok(
  $$ insert into public.purchases (user_id, razorpay_order_id, amount_paise, status) values ('aaaaaaaa-0000-0000-0000-000000000001', 'order_test_a_paid2', 99900, 'paid') $$,
  '23505', null, 'a second paid purchase for the same user fails'
);
select throws_ok(
  $$ update public.profiles set phone = '+911234567890' where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  '23514', null, 'phone must be an Indian mobile number in E.164'
);

-- ---------------------------------------------------------------------------
-- Function permissions
-- ---------------------------------------------------------------------------

select ok(not has_function_privilege('anon', 'public.mark_purchase_paid(text, text, text)', 'execute'), 'anon cannot execute mark_purchase_paid');
select ok(not has_function_privilege('authenticated', 'public.mark_purchase_paid(text, text, text)', 'execute'), 'authenticated cannot execute mark_purchase_paid');
select ok(not has_function_privilege('anon', 'public.issue_certificate(uuid, uuid)', 'execute'), 'anon cannot execute issue_certificate');
select ok(not has_function_privilege('authenticated', 'public.issue_certificate(uuid, uuid)', 'execute'), 'authenticated cannot execute issue_certificate');
select ok(not has_function_privilege('authenticated', 'public.custom_access_token_hook(jsonb)', 'execute'), 'authenticated cannot execute custom_access_token_hook');
select ok(has_function_privilege('supabase_auth_admin', 'public.custom_access_token_hook(jsonb)', 'execute'), 'supabase_auth_admin can execute custom_access_token_hook');
select ok(has_function_privilege('service_role', 'public.mark_purchase_paid(text, text, text)', 'execute'), 'service_role can execute mark_purchase_paid');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'admin\_%'
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))),
  0,
  'anon and authenticated cannot execute any admin_* function'
);

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$ select public.mark_purchase_paid('order_test_a1', 'pay_forged', 'upi') $$,
  '42501', null, 'a learner calling mark_purchase_paid is denied'
);
reset role;

-- ---------------------------------------------------------------------------
-- custom_access_token_hook. postgres cannot `set role supabase_auth_admin`
-- locally, so check that role's grants and policy, then call as postgres.
-- ---------------------------------------------------------------------------

select ok(has_table_privilege('supabase_auth_admin', 'public.profiles', 'select'), 'supabase_auth_admin can select profiles');
select policy_roles_are('public', 'profiles', 'profiles: token hook reads all', array['supabase_auth_admin'], 'the token hook has an RLS policy for supabase_auth_admin');
select is(
  (select public.custom_access_token_hook(jsonb_build_object(
    'user_id', (select id from auth.users where email = 'admin@test.local'),
    'claims', jsonb_build_object('role', 'authenticated')
  )) -> 'claims' -> 'user_role'),
  '"admin"'::jsonb,
  'hook adds user_role = admin for the seeded admin'
);
select is(
  (select public.custom_access_token_hook(jsonb_build_object(
    'user_id', (select id from auth.users where email = 'admin@test.local'),
    'claims', jsonb_build_object('role', 'authenticated')
  )) -> 'claims' -> 'signup_complete'),
  'true'::jsonb,
  'hook adds signup_complete = true for the seeded admin'
);
select is(
  (select public.custom_access_token_hook(jsonb_build_object(
    'user_id', 'aaaaaaaa-0000-0000-0000-000000000001',
    'claims', jsonb_build_object('role', 'authenticated')
  )) -> 'claims'),
  '{"role": "authenticated", "user_role": "learner", "signup_complete": false}'::jsonb,
  'hook adds user_role = learner and signup_complete = false, keeping other claims'
);

-- ---------------------------------------------------------------------------
-- format_code
-- ---------------------------------------------------------------------------

select is(public.format_code('CL', 1), 'CL-' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY') || '-000001', 'format_code zero-pads to 6 digits');
select is(public.format_code('CL', 1234567), 'CL-' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY') || '-1234567', 'format_code never truncates 7+ digits');

-- ---------------------------------------------------------------------------
-- mark_purchase_paid (as service_role, like the webhook)
-- ---------------------------------------------------------------------------

-- Learner B has order_test_b (created) and no paid purchase.
insert into public.purchases (user_id, razorpay_order_id, amount_paise) values
  ('aaaaaaaa-0000-0000-0000-000000000002', 'order_test_b2', 99900);

set local role service_role;
select is(public.mark_purchase_paid('order_missing', 'pay_x', 'upi'), 'unknown_order', 'mark_purchase_paid: unknown order');
select is(public.mark_purchase_paid('order_test_b', 'pay_b1', 'upi'), 'paid', 'mark_purchase_paid: first payment is paid');
reset role;

select results_eq(
  $$ select status, razorpay_payment_id, method, paid_at is not null, receipt_no ~ ('^CL-' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY') || '-[0-9]{6,}$')
     from public.purchases where razorpay_order_id = 'order_test_b' $$,
  $$ values ('paid'::text, 'pay_b1'::text, 'upi'::text, true, true) $$,
  'mark_purchase_paid records status, payment id, method, paid_at and a receipt number'
);

set local role service_role;
select is(public.mark_purchase_paid('order_test_b', 'pay_b1', 'upi'), 'already_recorded', 'mark_purchase_paid: replay of a paid order is already_recorded');
select is(public.mark_purchase_paid('order_test_b2', 'pay_b2', 'card'), 'duplicate', 'mark_purchase_paid: second paid order for the same user is duplicate');
select is(public.mark_purchase_paid('order_test_b2', 'pay_b2', 'card'), 'already_recorded', 'mark_purchase_paid: replay of a duplicate order is already_recorded');
reset role;

select results_eq(
  $$ select status, razorpay_payment_id, method, paid_at is not null, receipt_no is null
     from public.purchases where razorpay_order_id = 'order_test_b2' $$,
  $$ values ('duplicate'::text, 'pay_b2'::text, 'card'::text, true, true) $$,
  'a duplicate payment is recorded without a receipt number'
);

-- The browser confirms first (method unknown), the webhook follows with the
-- real method: an existing method is kept, a missing one is filled in, and a
-- different payment id changes nothing. Uses admin T's own order and removes it.
insert into public.purchases (user_id, razorpay_order_id, amount_paise) values
  ('aaaaaaaa-0000-0000-0000-000000000003', 'order_test_m1', 99900);

set local role service_role;
select is(public.mark_purchase_paid('order_test_m1', 'pay_m1', null), 'paid', 'mark_purchase_paid: paid with an unknown method');
select is(public.mark_purchase_paid('order_test_m1', 'pay_other', 'card'), 'already_recorded', 'mark_purchase_paid: replay with another payment id is already_recorded');
reset role;
select is(
  (select method from public.purchases where razorpay_order_id = 'order_test_m1'),
  null,
  'mark_purchase_paid: a different payment id does not set the method'
);

set local role service_role;
select is(public.mark_purchase_paid('order_test_m1', 'pay_m1', 'upi'), 'already_recorded', 'mark_purchase_paid: webhook replay is already_recorded');
select is(public.mark_purchase_paid('order_test_m1', 'pay_m1', 'card'), 'already_recorded', 'mark_purchase_paid: second replay is already_recorded');
reset role;
select is(
  (select method from public.purchases where razorpay_order_id = 'order_test_m1'),
  'upi',
  'mark_purchase_paid: the webhook fills in a missing method and a later one does not overwrite it'
);
delete from public.purchases where razorpay_order_id = 'order_test_m1';

-- ---------------------------------------------------------------------------
-- issue_certificate (as service_role)
-- ---------------------------------------------------------------------------

-- Course P has published lessons P1, P2 and draft P3. Learner A completes P1 only.
update public.lessons set duration_seconds = 120 where id = '11111111-0000-0000-0000-000000000001';
update public.lessons set duration_seconds = 300 where id = '11111111-0000-0000-0000-000000000002';
update public.lessons set duration_seconds = 999 where id = '11111111-0000-0000-0000-000000000003';
insert into public.lesson_progress (user_id, lesson_id, completed_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now());

set local role service_role;
select is(
  public.issue_certificate('aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001'),
  null,
  'issue_certificate returns null while a published lesson is incomplete'
);
reset role;

insert into public.lesson_progress (user_id, lesson_id, completed_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', now());

set local role service_role;
select matches(
  public.issue_certificate('aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001'),
  '^CL-CERT-' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY') || '-[0-9]{6,}$',
  'issue_certificate returns a CL-CERT-<year>-NNNNNN id once all published lessons are complete (draft lessons ignored)'
);
reset role;

select results_eq(
  $$ select credential_id, name_on_certificate from public.certificates
     where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and course_id = 'cccccccc-0000-0000-0000-000000000001' $$,
  $$ select public.issue_certificate('aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001'), 'Learner A Renamed'::text $$,
  'issue_certificate returns the same id on a second call and uses profiles.full_name'
);
select is(
  (select count(*)::int from public.certificates where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  1,
  'issue_certificate does not insert a second certificate'
);

-- The certificate keeps the title, lesson count and duration of the published
-- lessons at issue time (the draft lesson is not counted), whatever happens
-- to the course afterwards. Changes are put back at the end.
select results_eq(
  $$ select course_title, lesson_count, duration_seconds from public.certificates
     where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and course_id = 'cccccccc-0000-0000-0000-000000000001' $$,
  $$ values ('Published'::text, 2, 420) $$,
  'issue_certificate snapshots course title, published lesson count and duration'
);
update public.courses set status = 'draft', title = 'Renamed' where id = 'cccccccc-0000-0000-0000-000000000001';
update public.lessons set status = 'draft' where id = '11111111-0000-0000-0000-000000000002';
select results_eq(
  $$ select course_title, lesson_count, duration_seconds from public.certificates
     where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and course_id = 'cccccccc-0000-0000-0000-000000000001' $$,
  $$ values ('Published'::text, 2, 420) $$,
  'the certificate snapshot survives unpublishing and renaming the course and unpublishing a lesson'
);
update public.courses set status = 'published', title = 'Published' where id = 'cccccccc-0000-0000-0000-000000000001';
update public.lessons set status = 'published' where id = '11111111-0000-0000-0000-000000000002';
insert into public.courses (id, slug, title, topic, status) values
  ('cccccccc-0000-0000-0000-000000000003', 'test-empty', 'Empty', 'Test', 'published');
select is(
  public.issue_certificate('aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000003'),
  null,
  'issue_certificate returns null for a course with no published lessons'
);

-- ---------------------------------------------------------------------------
-- Buckets and storage policies
-- ---------------------------------------------------------------------------

select results_eq(
  $$ select id, public, file_size_limit, allowed_mime_types from storage.buckets
     where id in ('thumbnails', 'resources', 'avatars') order by id $$,
  $$ values
     ('avatars'::text, false, 2097152::bigint, array['image/jpeg', 'image/png', 'image/webp']::text[]),
     ('resources'::text, false, 1073741824::bigint, array['application/pdf', 'image/png', 'image/jpeg', 'audio/mpeg']::text[]),
     ('thumbnails'::text, true, 5242880::bigint, array['image/jpeg', 'image/png', 'image/webp']::text[]) $$,
  'buckets: thumbnails public; resources and avatars private; limits and types'
);

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values ('avatars', 'aaaaaaaa-0000-0000-0000-000000000001/me.png') $$,
  'learner can upload an avatar inside their own folder'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('avatars', 'aaaaaaaa-0000-0000-0000-000000000002/me.png') $$,
  '42501', null, 'learner cannot upload an avatar into another user''s folder'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('resources', 'r/forged.pdf') $$,
  '42501', null, 'learner cannot upload to resources'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('thumbnails', 't/forged.png') $$,
  '42501', null, 'learner cannot upload to thumbnails'
);
reset role;

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000003","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values ('resources', 'r/admin.pdf') $$,
  'admin can upload to resources'
);
select is(
  (select count(*)::int from storage.objects where bucket_id = 'avatars' and name like 'aaaaaaaa-0000-0000-0000-000000000001/%'),
  1,
  'admin can see learner avatars'
);
reset role;

-- ---------------------------------------------------------------------------
-- Admin overview functions (service role only)
-- ---------------------------------------------------------------------------

select ok(not has_function_privilege('anon', 'public.admin_overview_stats()', 'execute'), 'anon cannot execute admin_overview_stats');
select ok(not has_function_privilege('authenticated', 'public.admin_overview_stats()', 'execute'), 'authenticated cannot execute admin_overview_stats');
select ok(has_function_privilege('service_role', 'public.admin_overview_stats()', 'execute'), 'service_role can execute admin_overview_stats');
select ok(not has_function_privilege('anon', 'public.admin_recent_activity(int)', 'execute'), 'anon cannot execute admin_recent_activity');
select ok(not has_function_privilege('authenticated', 'public.admin_recent_activity(int)', 'execute'), 'authenticated cannot execute admin_recent_activity');
select ok(has_function_privilege('service_role', 'public.admin_recent_activity(int)', 'execute'), 'service_role can execute admin_recent_activity');
select ok(not has_function_privilege('anon', 'public.admin_top_courses(int)', 'execute'), 'anon cannot execute admin_top_courses');
select ok(not has_function_privilege('authenticated', 'public.admin_top_courses(int)', 'execute'), 'authenticated cannot execute admin_top_courses');
select ok(has_function_privilege('service_role', 'public.admin_top_courses(int)', 'execute'), 'service_role can execute admin_top_courses');
select ok(not has_function_privilege('anon', 'public.admin_content_stats()', 'execute'), 'anon cannot execute admin_content_stats');
select ok(not has_function_privilege('authenticated', 'public.admin_content_stats()', 'execute'), 'authenticated cannot execute admin_content_stats');
select ok(has_function_privilege('service_role', 'public.admin_content_stats()', 'execute'), 'service_role can execute admin_content_stats');
select ok(not has_function_privilege('anon', 'public.set_lesson_free_preview(uuid, boolean)', 'execute'), 'anon cannot execute set_lesson_free_preview');
select ok(not has_function_privilege('authenticated', 'public.set_lesson_free_preview(uuid, boolean)', 'execute'), 'authenticated cannot execute set_lesson_free_preview');
select ok(has_function_privilege('service_role', 'public.set_lesson_free_preview(uuid, boolean)', 'execute'), 'service_role can execute set_lesson_free_preview');
select ok(not has_function_privilege('anon', 'public.reorder_lessons(uuid, uuid[])', 'execute'), 'anon cannot execute reorder_lessons');
select ok(not has_function_privilege('authenticated', 'public.reorder_lessons(uuid, uuid[])', 'execute'), 'authenticated cannot execute reorder_lessons');
select ok(has_function_privilege('service_role', 'public.reorder_lessons(uuid, uuid[])', 'execute'), 'service_role can execute reorder_lessons');

-- Clear everything the stats read, so the numbers below are exact.
-- (Rolled back with the rest of the file.)
delete from public.certificates;
delete from public.lesson_progress;
delete from public.purchases;
update public.profiles set created_at = now() - interval '30 days';
update public.profiles set created_at = now() - interval '1 day' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
update public.profiles set created_at = now() - interval '8 days' where id = 'aaaaaaaa-0000-0000-0000-000000000002';
update public.profiles set created_at = now() - interval '1 day' where id = 'aaaaaaaa-0000-0000-0000-000000000003';

-- Learner A: P1 done, P2 started, P3 (draft lesson) done -> 1 of 2 published = 50.
-- Learner B: P1 and P2 done -> 100. Mean 75. Admin T: P1 done, but admins are
-- not learners, so T is in none of the numbers below.
-- Learner A also has progress only on a draft lesson of course P (P3): ignored.
insert into public.lesson_progress (user_id, lesson_id, completed_at, updated_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now() - interval '3 hours', now()),
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', null, now()),
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000003', now() - interval '4 hours', now()),
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', now() - interval '5 hours', now()),
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000002', now() - interval '6 hours', now()),
  ('aaaaaaaa-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000001', now() - interval '7 hours', now());

-- A paid the fee; B was charged twice; T has an unpaid order.
insert into public.purchases (user_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'order_ov_a', 'pay_ov_a', 19900, 'paid', now() - interval '2 hours'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'order_ov_b', 'pay_ov_b', 19900, 'duplicate', now() - interval '1 hour');
insert into public.purchases (user_id, razorpay_order_id, amount_paise) values
  ('aaaaaaaa-0000-0000-0000-000000000003', 'order_ov_t', 19900);

insert into public.certificates (user_id, course_id, credential_id, name_on_certificate, course_title, lesson_count, duration_seconds, issued_at) values
  ('aaaaaaaa-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000001', 'TEST-CERT-OV', 'Learner B', 'Published', 2, 600, now() - interval '30 minutes'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'cccccccc-0000-0000-0000-000000000001', 'TEST-CERT-OV-T', 'Admin T', 'Published', 2, 600, now() - interval '40 minutes');

select is(
  (select to_jsonb(s) from public.admin_overview_stats() s),
  jsonb_build_object(
    'total_users', (select count(*)::int from public.profiles where role <> 'admin'),
    'new_this_week', 1,
    'paid_users', 1,
    'published_courses', (select count(*)::int from public.courses where status = 'published'),
    'published_lessons', (select count(*)::int from public.lessons where status = 'published'),
    'draft_lessons', (select count(*)::int from public.lessons where status = 'draft'),
    'avg_completion_percent', 75
  ),
  'admin_overview_stats: counts, paid users (not duplicates) and rounded mean completion over published lessons'
);

select is((select count(*)::int from public.admin_recent_activity(100)), 
  (select count(*)::int from public.profiles where role <> 'admin') + 2 + 4 + 1,
  'activity has every learner signup, completion and certificate, and paid and duplicate payments (not the unpaid order)');
select is((select count(*)::int from public.admin_recent_activity(2)), 2, 'activity honours lim');
select is((select count(*)::int from public.admin_recent_activity(0)), 0, 'activity with lim 0 is empty');
select is(
  (select array_agg(kind order by at desc) from public.admin_recent_activity(3)),
  (select array_agg(kind) from (select kind from public.admin_recent_activity(100) order by at desc, kind limit 3) x),
  'activity lim returns the newest rows'
);
select is(
  (select text from public.admin_recent_activity(100) where kind = 'duplicate_payment'),
  'paid twice, refund manually',
  'duplicate payment is labelled paid twice, refund manually'
);
select is(
  (select actor_name from public.admin_recent_activity(100) where kind = 'duplicate_payment'),
  'Learner B',
  'activity uses the profile name'
);
select is(
  (select text from public.admin_recent_activity(100) where kind = 'payment'),
  'paid the ₹199 platform fee',
  'payment text carries the rupee amount'
);
select is(
  (select text from public.admin_recent_activity(100) where kind = 'certificate'),
  'earned the Published certificate',
  'certificate text names the course'
);
select is(
  (select count(*)::int from public.admin_recent_activity(100) where kind = 'completion' and text = 'completed P3 renamed'),
  1,
  'completion text names the lesson'
);

-- No name: the email local part. Learner.A is mixed case in, lower case stored.
update public.profiles set full_name = null where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select is(
  (select actor_name from public.admin_recent_activity(100) where kind = 'signup' and actor_name = 'learner.a'),
  'learner.a',
  'actor_name falls back to the email local part'
);
update public.profiles set full_name = '   ' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select is(
  (select count(*)::int from public.admin_recent_activity(100) where kind = 'signup' and actor_name = 'learner.a'),
  1,
  'a blank name also falls back to the email local part'
);

select is(
  (select to_jsonb(t) - 'id' - 'thumbnail_path' from public.admin_top_courses(10) t where slug = 'test-published'),
  jsonb_build_object('slug', 'test-published', 'title', 'Published', 'lesson_count', 2, 'learners', 2, 'avg_completion_percent', 75),
  'admin_top_courses: learners with progress and rounded mean completion for a published course'
);
select is(
  (select count(*)::int from public.admin_top_courses(10) where slug = 'test-draft'),
  0,
  'admin_top_courses leaves out draft courses'
);
select is(
  (select slug from public.admin_top_courses(1)),
  'test-published',
  'admin_top_courses ranks by learners and honours lim'
);

select is(
  (select count(*)::int from public.admin_recent_activity(100) where actor_name in ('admin.t', 'Test Admin')),
  0,
  'activity leaves out admin signups, completions and certificates'
);

-- A payment is a money record: it stays in the feed whoever made it.
insert into public.purchases (user_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at) values
  ('aaaaaaaa-0000-0000-0000-000000000003', 'order_ov_t_paid', 'pay_ov_t', 19900, 'paid', now() - interval '3 hours');
select is(
  (select paid_users from public.admin_overview_stats()),
  1,
  'an admin''s payment does not count as a paid learner'
);
select is(
  (select count(*)::int from public.admin_recent_activity(100) where kind = 'payment' and actor_name = 'admin.t'),
  1,
  'an admin''s payment is still in the activity feed'
);
delete from public.purchases where razorpay_order_id = 'order_ov_t_paid';

-- ---------------------------------------------------------------------------
-- Admin content (AD2): stats, free preview, reorder
-- ---------------------------------------------------------------------------

-- Views: learners with a lesson_progress row for the lesson (drafts too).
select is(
  (select jsonb_object_agg(id, total) from public.admin_content_stats() where kind = 'lesson'
     and id in ('11111111-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002',
                '11111111-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000004')),
  jsonb_build_object(
    '11111111-0000-0000-0000-000000000001', 2,
    '11111111-0000-0000-0000-000000000002', 2,
    '11111111-0000-0000-0000-000000000003', 1,
    '11111111-0000-0000-0000-000000000004', 0),
  'admin_content_stats: views are learners with progress per lesson, 0 when none'
);
-- Enrolled: same definition as admin_top_courses.learners (progress on a published lesson).
select is(
  (select total from public.admin_content_stats() where kind = 'course' and id = 'cccccccc-0000-0000-0000-000000000001'),
  (select learners from public.admin_top_courses(10) where id = 'cccccccc-0000-0000-0000-000000000001'),
  'admin_content_stats: enrolled matches admin_top_courses learners'
);
select is(
  (select total from public.admin_content_stats() where kind = 'course' and id = 'cccccccc-0000-0000-0000-000000000002'),
  0,
  'admin_content_stats: a draft course with no progress has 0 enrolled'
);

-- Free preview: turning it on clears the others of the course, in one call.
select lives_ok(
  $$ select public.set_lesson_free_preview('11111111-0000-0000-0000-000000000002', true) $$,
  'set_lesson_free_preview moves the mark without tripping the one-per-course index'
);
select is(
  (select array_agg(id) from public.lessons
     where course_id = 'cccccccc-0000-0000-0000-000000000001' and is_free_preview),
  array['11111111-0000-0000-0000-000000000002']::uuid[],
  'turning free preview on clears it on the other lessons of the course'
);
select is(
  (select is_free_preview from public.lessons where id = '11111111-0000-0000-0000-000000000004'),
  false,
  'free preview of another course is untouched'
);
select public.set_lesson_free_preview('11111111-0000-0000-0000-000000000002', false);
select is(
  (select count(*)::int from public.lessons where course_id = 'cccccccc-0000-0000-0000-000000000001' and is_free_preview),
  0,
  'turning free preview off leaves the course with none'
);

-- Reorder: positions follow the given order; the id list must be exactly the course's lessons.
select lives_ok(
  $$ select public.reorder_lessons('cccccccc-0000-0000-0000-000000000001', array[
       '11111111-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002']::uuid[]) $$,
  'reorder_lessons accepts the course''s lessons in a new order'
);
select is(
  (select array_agg(id order by position) from public.lessons where course_id = 'cccccccc-0000-0000-0000-000000000001'),
  array['11111111-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002']::uuid[],
  'reorder_lessons renumbers positions 1..n in the given order'
);
select throws_ok(
  $$ select public.reorder_lessons('cccccccc-0000-0000-0000-000000000001', array[
       '11111111-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002']::uuid[]) $$,
  'P0001', null, 'reorder_lessons rejects a list that misses a lesson'
);
select throws_ok(
  $$ select public.reorder_lessons('cccccccc-0000-0000-0000-000000000001', array[
       '11111111-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002',
       '11111111-0000-0000-0000-000000000004']::uuid[]) $$,
  'P0001', null, 'reorder_lessons rejects a lesson of another course'
);
select throws_ok(
  $$ select public.reorder_lessons('cccccccc-0000-0000-0000-000000000001', array[
       '11111111-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001',
       '11111111-0000-0000-0000-000000000002']::uuid[]) $$,
  'P0001', null, 'reorder_lessons rejects a repeated id'
);

-- ---------------------------------------------------------------------------
-- Admin users (AD3): admin_list_users
-- ---------------------------------------------------------------------------

select ok(not has_function_privilege('anon', 'public.admin_list_users(text, text, int, int)', 'execute'), 'anon cannot execute admin_list_users');
select ok(not has_function_privilege('authenticated', 'public.admin_list_users(text, text, int, int)', 'execute'), 'authenticated cannot execute admin_list_users');
select ok(has_function_privilege('service_role', 'public.admin_list_users(text, text, int, int)', 'execute'), 'service_role can execute admin_list_users');

-- Fixtures. U1 paid, U2 free, U3 free with a duplicate charge only. Emails
-- share "@list.test"; U2's name has a literal % and _ for the escape checks.
insert into auth.users (id, instance_id, aud, role, email, last_sign_in_at) values
  ('bbbbbbbb-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'u1@list.test', '2026-12-01 10:00:00+00'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'u2@list.test', null),
  ('bbbbbbbb-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'u3@list.test', null);
update public.profiles set full_name = 'Una One', phone = '+919111111101', created_at = now() - interval '3 days' where id = 'bbbbbbbb-0000-0000-0000-000000000001';
update public.profiles set full_name = '100% done_ok', created_at = now() - interval '2 days' where id = 'bbbbbbbb-0000-0000-0000-000000000002';
update public.profiles set full_name = 'Uma Three', phone = '+919111111103', created_at = now() - interval '1 day' where id = 'bbbbbbbb-0000-0000-0000-000000000003';

-- Course Q: three published lessons. Course D (draft) already has D1.
insert into public.courses (id, slug, title, topic, status) values
  ('cccccccc-0000-0000-0000-0000000000f1', 'test-list-q', 'Course Q', 'Test', 'published');
insert into public.lessons (id, course_id, position, title, bunny_video_id, status) values
  ('11111111-0000-0000-0000-0000000000a1', 'cccccccc-0000-0000-0000-0000000000f1', 1, 'Q1', 'test-q1', 'published'),
  ('11111111-0000-0000-0000-0000000000a2', 'cccccccc-0000-0000-0000-0000000000f1', 2, 'Q2', 'test-q2', 'published'),
  ('11111111-0000-0000-0000-0000000000a3', 'cccccccc-0000-0000-0000-0000000000f1', 3, 'Q3', 'test-q3', 'published');

-- U1: P1 done two hours ago, Q1 done an hour ago (the latest), and a newer
-- row on the draft course's lesson D1 (ignored). U3: progress on P3, a draft lesson (ignored).
insert into public.lesson_progress (user_id, lesson_id, completed_at, updated_at) values
  ('bbbbbbbb-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now() - interval '2 hours', now() - interval '2 hours'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '11111111-0000-0000-0000-0000000000a1', now() - interval '1 hour', now() - interval '1 hour'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000004', now(), now()),
  ('bbbbbbbb-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000003', now(), now());

insert into public.purchases (user_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at) values
  ('bbbbbbbb-0000-0000-0000-000000000001', 'order_list_1', 'pay_list_1', 19900, 'paid', now()),
  ('bbbbbbbb-0000-0000-0000-000000000003', 'order_list_3', 'pay_list_3', 19900, 'duplicate', now());
insert into public.purchases (user_id, razorpay_order_id, amount_paise) values
  ('bbbbbbbb-0000-0000-0000-000000000002', 'order_list_2', 19900);

select is(
  (select jsonb_agg(to_jsonb(r) - 'id' - 'last_sign_in_at' order by r.email) from public.admin_list_users('@list.test', 'all', 25, 0) r),
  jsonb_build_array(
    jsonb_build_object('full_name', 'Una One', 'email', 'u1@list.test', 'phone', '+919111111101',
      'latest_course_title', 'Course Q', 'latest_course_percent', 33,
      'has_access', true, 'has_duplicate', false, 'total', 3, 'joined_free', false),
    jsonb_build_object('full_name', '100% done_ok', 'email', 'u2@list.test', 'phone', null,
      'latest_course_title', null, 'latest_course_percent', null,
      'has_access', false, 'has_duplicate', false, 'total', 3, 'joined_free', false),
    jsonb_build_object('full_name', 'Uma Three', 'email', 'u3@list.test', 'phone', '+919111111103',
      'latest_course_title', null, 'latest_course_percent', null,
      'has_access', false, 'has_duplicate', true, 'total', 3, 'joined_free', false)
  ),
  'admin_list_users: latest published course with floor percent (drafts ignored), access (an unpaid order is not access) and the duplicate flag'
);
select is(
  (select to_char(last_sign_in_at at time zone 'utc', 'YYYY-MM-DD HH24:MI') from public.admin_list_users('u1@list.test', 'all', 25, 0)),
  '2026-12-01 10:00',
  'admin_list_users returns auth.users.last_sign_in_at'
);
select is(
  (select last_sign_in_at from public.admin_list_users('u2@list.test', 'all', 25, 0)),
  null::timestamptz,
  'admin_list_users: never signed in is null'
);

-- Search: name, email, phone (ilike), newest sign-up first.
select is((select count(*)::int from public.admin_list_users('UNA ONE', 'all', 25, 0)), 1, 'search matches the name, ignoring case');
select is((select count(*)::int from public.admin_list_users('+919111111103', 'all', 25, 0)), 1, 'search matches the phone');
select is((select count(*)::int from public.admin_list_users('91111111', 'all', 25, 0)), 2, 'search matches part of a phone');
select is(
  (select array_agg(email order by created_at desc) from public.admin_list_users('@list.test', 'all', 25, 0) r
     join public.profiles p using (id, email)),
  array['u3@list.test', 'u2@list.test', 'u1@list.test'],
  'admin_list_users orders newest sign-ups first'
);
select is((select count(*)::int from public.admin_list_users('', 'all', 25, 0)), (select count(*)::int from public.profiles where role <> 'admin'), 'an empty search lists every learner');
select is((select count(*)::int from public.admin_list_users(null, 'all', 25, 0)), (select count(*)::int from public.profiles where role <> 'admin'), 'a null search lists every learner');

-- % and _ in the search text are literal characters, not wildcards.
select is((select count(*)::int from public.admin_list_users('%', 'all', 25, 0)), 1, 'a % in the search matches only a name that contains %');
select is((select count(*)::int from public.admin_list_users('u_@list', 'all', 25, 0)), 0, 'a _ in the search is not a single-character wildcard');
select is((select count(*)::int from public.admin_list_users('done\_ok', 'all', 25, 0)), 0, 'a backslash is literal too');
select is((select count(*)::int from public.admin_list_users('done_ok', 'all', 25, 0)), 1, 'a literal _ still matches');

-- Access filter.
select is(
  (select array_agg(email order by email) from public.admin_list_users('@list.test', 'paid', 25, 0)),
  array['u1@list.test'],
  'paid tab: only the learner with a paid purchase (a duplicate alone is not access)'
);
select is(
  (select array_agg(email order by email) from public.admin_list_users('@list.test', 'free', 25, 0)),
  array['u2@list.test', 'u3@list.test'],
  'free tab: everyone else'
);
select is(
  (select count(*)::int from public.admin_list_users('admin.t@example.com', 'all', 25, 0)),
  0,
  'an admin is not listed, even when searched by email'
);
select is(
  (select count(*)::int from public.admin_list_users('+919000000001', 'all', 25, 0)),
  0,
  'an admin is not found by mobile either'
);
select is(
  (select count(*)::int from public.admin_list_users('', 'paid', 25, 0)) + (select count(*)::int from public.admin_list_users('', 'free', 25, 0)),
  (select count(*)::int from public.admin_list_users('', 'all', 25, 0)),
  'paid and free partition all'
);

-- Paging: the total is the match count on every row; a page past the end has no rows.
select is((select count(*)::int from public.admin_list_users('@list.test', 'all', 2, 0)), 2, 'first page holds lim rows');
select is((select array_agg(distinct total) from public.admin_list_users('@list.test', 'all', 2, 0)), array[3::bigint], 'total counts all matches, not the page');
select is((select array_agg(email order by created_at desc) from public.admin_list_users('@list.test', 'all', 2, 2) r join public.profiles p using (id, email)), array['u1@list.test'], 'second page holds the rest');
select is((select count(*)::int from public.admin_list_users('@list.test', 'all', 2, 6)), 0, 'a page past the end is empty');

update public.profiles set role = 'learner' where id = 'aaaaaaaa-0000-0000-0000-000000000003';
select is(
  (select count(*)::int from public.admin_list_users('admin.t@example.com', 'all', 25, 0)),
  1,
  'a demoted admin is listed again'
);
update public.profiles set role = 'admin' where id = 'aaaaaaaa-0000-0000-0000-000000000003';

select * from finish();
rollback;
