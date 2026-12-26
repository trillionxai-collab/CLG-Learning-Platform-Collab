-- custom_access_token_hook refuses a code or link sign-in to a finished
-- account whose email was never proven, unless the server has just allowed it
-- (profiles.code_sign_in_until). Runs in one transaction that is rolled back.

begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, instance_id, aud, role, email) values
  ('cccccccc-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cs.unverified@example.com'),
  ('cccccccc-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cs.verified@example.com'),
  ('cccccccc-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cs.unfinished@example.com');
update public.profiles set signup_completed_at = now() where id = 'cccccccc-0000-0000-0000-000000000001';
update public.profiles set signup_completed_at = now(), email_verified_at = now() where id = 'cccccccc-0000-0000-0000-000000000002';

create function pg_temp.hook(p_user int, p_method text) returns jsonb language sql as $$
  select public.custom_access_token_hook(jsonb_build_object(
    'user_id', 'cccccccc-0000-0000-0000-00000000000' || p_user,
    'claims', '{"sub": "x"}'::jsonb,
    'authentication_method', p_method));
$$;

select is(
  pg_temp.hook(1, m) -> 'error',
  '{"http_code": 403, "message": "Verify your email first."}'::jsonb,
  'unverified email: refuses ' || m
) from unnest(array['otp', 'magiclink', 'recovery', 'invite', 'email/signup', 'email_change']) m;
select is(pg_temp.hook(1, 'otp') -> 'claims', null, 'a refusal carries no claims');
select ok(pg_temp.hook(1, null) ? 'error', 'unverified email: refuses an unnamed method');

select ok(
  not pg_temp.hook(1, m) ? 'error' and (pg_temp.hook(1, m) #>> '{claims,signup_complete}')::boolean,
  'unverified email: allows ' || m
) from unnest(array['password', 'token_refresh']) m;

select ok(not pg_temp.hook(2, m) ? 'error', 'verified email: allows ' || m)
  from unnest(array['otp', 'recovery', 'password']) m;
select ok(not pg_temp.hook(3, m) ? 'error', 'unfinished sign-up: allows ' || m)
  from unnest(array['otp', 'magiclink']) m;

update public.profiles set code_sign_in_until = now() + interval '1 minute' where id = 'cccccccc-0000-0000-0000-000000000001';
select ok(not pg_temp.hook(1, 'otp') ? 'error', 'just allowed by the server: a code signs in');
select is(pg_temp.hook(1, 'otp') #>> '{claims,user_role}', 'learner', 'and the claims are as usual');
update public.profiles set code_sign_in_until = now() - interval '1 second' where id = 'cccccccc-0000-0000-0000-000000000001';
select ok(pg_temp.hook(1, 'otp') ? 'error', 'the permission runs out');

select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$ update public.profiles set code_sign_in_until = now() + interval '1 day' where id = 'cccccccc-0000-0000-0000-000000000001' $$,
  '42501', null, 'a learner cannot allow it themselves'
);
reset role;
select ok(not has_function_privilege('authenticated', 'public.custom_access_token_hook(jsonb)', 'execute'), 'authenticated still cannot execute the hook');

select * from finish();
rollback;
