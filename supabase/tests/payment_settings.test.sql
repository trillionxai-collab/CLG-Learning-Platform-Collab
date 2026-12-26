-- The payment switch: who has access while payments are on and off, who stays
-- free, and who may read or change the settings. Sets its own switch values.
-- Runs in one transaction that is rolled back.

begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

insert into auth.users (id, instance_id, aud, role, email)
select ('dddddddd-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000000',
       'authenticated', 'authenticated', 'pay.' || n || '@example.com'
from generate_series(1, 6) n;

create function pg_temp.switch(p_on boolean) returns void language sql as $$
  update public.payment_settings set enabled = p_on;
$$;
create function pg_temp.finish(p_user int) returns void language sql as $$
  update public.profiles set signup_completed_at = now()
  where id = ('dddddddd-0000-0000-0000-00000000000' || p_user)::uuid;
$$;
create function pg_temp.joined_free(p_user int) returns boolean language sql as $$
  select joined_free from public.profiles where id = ('dddddddd-0000-0000-0000-00000000000' || p_user)::uuid;
$$;
-- What has_platform_access() answers for that signed-in user.
create function pg_temp.access(p_user int) returns boolean language plpgsql as $$
declare answer boolean;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'dddddddd-0000-0000-0000-00000000000' || p_user, 'role', 'authenticated')::text, true);
  answer := public.has_platform_access();
  perform set_config('request.jwt.claims', '', true);
  return answer;
end;
$$;

-- 1 joins while payments are off; 2 joins while on and does not pay; 3 joins
-- while on and pays; 4 never finishes; 5 is an admin; 6 is added further down.
select pg_temp.switch(false);
select pg_temp.finish(1);
select pg_temp.switch(true);
select pg_temp.finish(2);
select pg_temp.finish(3);
insert into public.purchases (user_id, razorpay_order_id, amount_paise, status, paid_at) values
  ('dddddddd-0000-0000-0000-000000000002', 'order_pay_2', 19900, 'created', null),
  ('dddddddd-0000-0000-0000-000000000003', 'order_pay_3', 19900, 'paid', now());
update public.profiles set role = 'admin' where id = 'dddddddd-0000-0000-0000-000000000005';

select is(pg_temp.joined_free(1), true, 'finishing sign-up while payments are off marks the learner free');
select is(pg_temp.joined_free(2), false, 'finishing sign-up while payments are on does not');
select is(pg_temp.joined_free(4), false, 'an unfinished sign-up is not marked');

-- Payments on.
select is(pg_temp.access(1), true, 'on: joined while off has access');
select is(pg_temp.access(2), false, 'on: joined while on and unpaid has no access');
select is(pg_temp.access(3), true, 'on: paid has access');
select is(pg_temp.access(4), false, 'on: unfinished sign-up has no access');
select is(pg_temp.access(5), true, 'on: admin has access');

-- Payments off.
select pg_temp.switch(false);
select is(pg_temp.access(1), true, 'off: joined while off has access');
select is(pg_temp.access(2), true, 'off: joined while on and unpaid has access');
select is(pg_temp.access(3), true, 'off: paid has access');
select is(pg_temp.access(4), false, 'off: unfinished sign-up has no access');
select is(pg_temp.access(5), true, 'off: admin has access');

-- An already finished profile keeps its mark, whatever is saved on it.
select pg_temp.finish(2);
update public.profiles set full_name = 'Still Two' where id = 'dddddddd-0000-0000-0000-000000000002';
select is(pg_temp.joined_free(2), false, 'saving a finished profile while payments are off does not mark it free');

-- On again.
select pg_temp.switch(true);
select is(pg_temp.access(1), true, 'on again: joined while off stays free');
select is(pg_temp.access(2), false, 'on again: joined while on must pay');
select pg_temp.finish(1);
select is(pg_temp.joined_free(1), true, 'saving a finished profile while payments are on does not remove the mark');

-- A profile that is inserted already finished follows the same rule.
delete from public.profiles where id = 'dddddddd-0000-0000-0000-000000000006';
select pg_temp.switch(false);
insert into public.profiles (id, email, signup_completed_at)
values ('dddddddd-0000-0000-0000-000000000006', 'pay.6@example.com', now());
select is(pg_temp.joined_free(6), true, 'a profile inserted finished while payments are off is marked free');
select pg_temp.switch(true);

-- The settings row.
select is((select count(*)::int from public.payment_settings), 1, 'there is one settings row');
select throws_ok($$ insert into public.payment_settings default values $$, '23505', null, 'no second settings row');
select throws_ok($$ insert into public.payment_settings (id) values (false) $$, '23514', null, 'the settings row id is always true');
select throws_ok($$ update public.payment_settings set fee_paise = 0 $$, '23514', null, 'the fee cannot be 0');
select throws_ok($$ update public.payment_settings set fee_paise = 10000001 $$, '23514', null, 'the fee cannot be over 1,00,000 rupees');
select lives_ok($$ update public.payment_settings set fee_paise = 100 $$, 'the fee can be 1 rupee');
select lives_ok($$ update public.payment_settings set fee_paise = 10000000 $$, 'the fee can be 1,00,000 rupees');

-- Who can reach it.
select ok(not has_table_privilege(r, 'public.payment_settings', 'select, insert, update, delete'), r || ' cannot reach payment_settings')
  from unnest(array['anon', 'authenticated']) r;
select ok(has_table_privilege('service_role', 'public.payment_settings', 'select'), 'service_role can read payment_settings');
select ok(has_table_privilege('service_role', 'public.payment_settings', 'update'), 'service_role can change payment_settings');
select ok((select relrowsecurity from pg_class where oid = 'public.payment_settings'::regclass), 'payment_settings has row level security');
select ok(not has_function_privilege(r, 'public.mark_joined_free()', 'execute'), r || ' cannot execute mark_joined_free')
  from unnest(array['anon', 'authenticated']) r;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "dddddddd-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select throws_ok(
  $$ update public.profiles set joined_free = true where id = 'dddddddd-0000-0000-0000-000000000002' $$,
  '42501', null, 'a learner cannot mark themselves free'
);
reset role;

-- The admin list: free and paid are separate facts.
select is(
  (select jsonb_object_agg(email, jsonb_build_array(joined_free, has_access)) from public.admin_list_users('pay.', 'all', 25, 0)),
  '{"pay.1@example.com": [true, false], "pay.2@example.com": [false, false], "pay.3@example.com": [false, true],
    "pay.4@example.com": [false, false], "pay.6@example.com": [true, false]}'::jsonb,
  'admin_list_users returns joined_free next to the paid flag'
);
select ok(
  not has_function_privilege('authenticated', 'public.admin_list_users(text, text, int, int)', 'execute'),
  'learners still cannot execute admin_list_users'
);

select * from finish();
rollback;
