-- Local test data. Runs after migrations on `supabase db reset`.
--
-- Users (password `password123` for both):
--   admin    admin@test.local    +919000000001  11111111-1111-1111-1111-111111111111
--   learner  learner@test.local  +919000000002  22222222-2222-2222-2222-222222222222
-- Courses: two published (4 published lessons each, lesson 1 free preview)
-- and one draft. Payments are on and the learner has not paid.

-- Auth users. The string token columns must be '' (not null) for GoTrue.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token
)
select
  '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
  extensions.crypt('password123', extensions.gen_salt('bf')), now(),
  '{"provider": "email", "providers": ["email"]}', '{}', now(), now(),
  '', '', '', '', '', '', '', ''
from (values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'admin@test.local'),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'learner@test.local')
) as u (id, email);

insert into auth.identities (
  id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at
)
select
  gen_random_uuid(), u.id, u.id::text, 'email',
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  now(), now(), now()
from auth.users u
where u.id in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222');

-- Payments on, before the profiles below are finished: the learner has to pay.
update public.payment_settings set enabled = true;

-- Profiles come from the handle_new_user trigger; fill in the rest.
update public.profiles
  set full_name = 'Test Admin', phone = '+919000000001', role = 'admin', signup_completed_at = now(), email_verified_at = now()
  where id = '11111111-1111-1111-1111-111111111111';
update public.profiles
  set full_name = 'Test Learner', phone = '+919000000002', signup_completed_at = now(), email_verified_at = now()
  where id = '22222222-2222-2222-2222-222222222222';

-- Courses.
insert into public.courses (id, slug, title, description, topic, status, sort_order) values
  ('c0000000-0000-0000-0000-000000000001', 'vijaya-basics', 'Vijaya Basics',
   'What the cannabis leaf is in Ayurveda, how it has been used, and how to use it responsibly.',
   'Natural Living', 'published', 1),
  ('c0000000-0000-0000-0000-000000000002', 'calm-mind', 'Calm Mind',
   'Simple daily practices for stress, sleep and mood.',
   'Emotional Wellness', 'published', 2),
  ('c0000000-0000-0000-0000-000000000003', 'reconnect-with-nature', 'Reconnect with Nature',
   'A course still being written.',
   'Reconnection', 'draft', 3);

-- Lessons. bunny_video_id values are fake but stable: seed-video-<course>-<lesson>.
insert into public.lessons (course_id, position, title, description, bunny_video_id, duration_seconds, status, is_free_preview) values
  ('c0000000-0000-0000-0000-000000000001', 1, 'What is Vijaya?', 'The leaf, the plant and the name.', 'seed-video-1-1', 312, 'published', true),
  ('c0000000-0000-0000-0000-000000000001', 2, 'Vijaya in Ayurvedic texts', 'Where it appears and how it was prepared.', 'seed-video-1-2', 547, 'published', false),
  ('c0000000-0000-0000-0000-000000000001', 3, 'Leaf, seed and flower', 'What differs between parts of the plant.', 'seed-video-1-3', 486, 'published', false),
  ('c0000000-0000-0000-0000-000000000001', 4, 'Using it responsibly', 'Dosage, timing and the law in India.', 'seed-video-1-4', 655, 'published', false),
  ('c0000000-0000-0000-0000-000000000002', 1, 'Why calm matters', 'How stress shows up in the body.', 'seed-video-2-1', 268, 'published', true),
  ('c0000000-0000-0000-0000-000000000002', 2, 'Breathing for the busy', 'Three short breathing practices.', 'seed-video-2-2', 421, 'published', false),
  ('c0000000-0000-0000-0000-000000000002', 3, 'A better night''s sleep', 'An evening routine that sticks.', 'seed-video-2-3', 593, 'published', false),
  ('c0000000-0000-0000-0000-000000000002', 4, 'Building the habit', 'Making the practices part of your day.', 'seed-video-2-4', 377, 'published', false),
  ('c0000000-0000-0000-0000-000000000003', 1, 'Coming soon', 'Draft lesson.', 'seed-video-3-1', 240, 'draft', false);
