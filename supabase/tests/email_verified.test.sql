-- profiles.email_verified_at: seed users are verified, new users are not, and
-- a learner cannot write the column. Runs in one transaction that is rolled back.

begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

-- Before any fixture: only the seeded profiles exist.
select is(
  (select count(*) from public.profiles where email_verified_at is null),
  0::bigint,
  'seed users are verified'
);

insert into auth.users (id, instance_id, aud, role, email) values
  ('bbbbbbbb-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ev.a@example.com');

select is(
  (select email_verified_at from public.profiles where id = 'bbbbbbbb-0000-0000-0000-000000000001'),
  null,
  'a new profile starts unverified'
);

select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$ update public.profiles set email_verified_at = now() where id = 'bbbbbbbb-0000-0000-0000-000000000001' $$,
  '42501', null, 'learner cannot update profiles.email_verified_at'
);
reset role;

select * from finish();
rollback;
