-- WhatsApp sign-in codes: `store_phone_code` and `check_phone_code`.
-- Runs in one transaction that is rolled back. Time is moved by editing the
-- row's timestamps.

begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

-- ---------------------------------------------------------------------------
-- store_phone_code
-- ---------------------------------------------------------------------------

select is(public.store_phone_code('+919800000001', 'hash-1'), 'ok', 'first code is stored');
select ok(
  (select expires_at between now() + interval '4 minutes' and now() + interval '6 minutes'
     from public.phone_codes where phone = '+919800000001'),
  'a code lasts 5 minutes'
);
select is(public.store_phone_code('+919800000001', 'hash-2'), 'cooldown', 'a second code within 60 s is refused');
select is((select code_hash from public.phone_codes where phone = '+919800000001'), 'hash-1', 'the refused code is not stored');

update public.phone_codes set sent_at = now() - interval '61 seconds', verified_at = now()
 where phone = '+919800000001';
select is(public.store_phone_code('+919800000001', 'hash-2'), 'ok', 'a new code after 60 s is stored');
select is(
  (select row(code_hash, sends, verified_at is null)::text from public.phone_codes where phone = '+919800000001'),
  row('hash-2', 2, true)::text,
  'the new code replaces the old one, counts the send and clears verified'
);

update public.phone_codes set sent_at = now() - interval '61 seconds', sends = 10
 where phone = '+919800000001';
select is(public.store_phone_code('+919800000001', 'hash-3'), 'limit', 'at most 10 codes a day');

update public.phone_codes set window_start = now() - interval '25 hours', failed_attempts = 4
 where phone = '+919800000001';
select is(public.store_phone_code('+919800000001', 'hash-3'), 'ok', 'the daily limit resets after 24 hours');
select is(
  (select row(sends, failed_attempts, window_start > now() - interval '1 minute')::text
     from public.phone_codes where phone = '+919800000001'),
  row(1, 0, true)::text,
  'a new day starts the counts again'
);

-- The wait is only for a code that can still be used.
do $$ begin perform public.store_phone_code('+919800000007', 'used'); end $$;
update public.phone_codes set verified_at = now() where phone = '+919800000007';
select is(public.store_phone_code('+919800000007', 'next'), 'ok', 'a used code does not hold back a new one');
do $$ begin perform public.store_phone_code('+919800000008', 'old'); end $$;
update public.phone_codes set expires_at = now() - interval '1 second' where phone = '+919800000008';
select is(public.store_phone_code('+919800000008', 'next'), 'ok', 'an expired code does not hold back a new one');

select throws_ok(
  $$ select public.store_phone_code('+911234567890', 'x') $$,
  '23514', null, 'only Indian mobiles in E.164'
);

-- ---------------------------------------------------------------------------
-- check_phone_code
-- ---------------------------------------------------------------------------

do $$ begin perform public.store_phone_code('+919800000002', 'right'); end $$;
select is(public.check_phone_code('+919800000002', 'wrong'), 'wrong', 'a wrong code');
select is((select failed_attempts from public.phone_codes where phone = '+919800000002'), 1, 'a wrong code is counted');
select is(public.check_phone_code('+919800000002', 'right'), 'ok', 'the right code');
select ok((select verified_at is not null from public.phone_codes where phone = '+919800000002'), 'the right code marks the phone verified');
select is(public.check_phone_code('+919800000002', 'right'), 'expired', 'a code works once');

select is(public.check_phone_code('+919800000099', 'right'), 'expired', 'no code for this phone');

do $$ begin perform public.store_phone_code('+919800000003', 'right'); end $$;
update public.phone_codes set expires_at = now() - interval '1 second' where phone = '+919800000003';
select is(public.check_phone_code('+919800000003', 'right'), 'expired', 'an expired code');
select is((select failed_attempts from public.phone_codes where phone = '+919800000003'), 0, 'an expired code is not counted as wrong');

do $$ begin perform public.store_phone_code('+919800000004', 'right'); end $$;
update public.phone_codes set failed_attempts = 9 where phone = '+919800000004';
select is(public.check_phone_code('+919800000004', 'wrong'), 'locked', 'the 10th wrong code locks the phone');
select is(public.check_phone_code('+919800000004', 'right'), 'locked', 'a locked phone refuses even the right code');
update public.phone_codes set sent_at = now() - interval '61 seconds' where phone = '+919800000004';
select is(public.store_phone_code('+919800000004', 'new'), 'limit', 'a locked phone gets no new codes');

-- A code that is still valid when the 24-hour window ends: wrong tries start
-- a new count instead of going unchecked.
do $$ begin perform public.store_phone_code('+919800000009', 'right'); end $$;
update public.phone_codes set failed_attempts = 10, window_start = now() - interval '25 hours'
 where phone = '+919800000009';
select is(public.check_phone_code('+919800000009', 'wrong'), 'wrong', 'after the window a wrong code starts a new count');
select is(
  (select row(failed_attempts, window_start > now() - interval '1 minute')::text
     from public.phone_codes where phone = '+919800000009'),
  row(1, true)::text,
  'the new window counts from this try'
);
update public.phone_codes set failed_attempts = 9 where phone = '+919800000009';
select is(public.check_phone_code('+919800000009', 'wrong'), 'locked', 'the new window locks at 10 again');
select is(public.check_phone_code('+919800000009', 'right'), 'locked', 'and stays locked');

-- ---------------------------------------------------------------------------
-- Access: service role only
-- ---------------------------------------------------------------------------

set local role anon;
select throws_ok($$ select * from public.phone_codes $$, '42501', null, 'anon cannot read phone_codes');
select throws_ok($$ select public.store_phone_code('+919800000005', 'x') $$, '42501', null, 'anon cannot store a code');
reset role;

set local role authenticated;
select throws_ok($$ select * from public.phone_codes $$, '42501', null, 'authenticated cannot read phone_codes');
select throws_ok($$ select public.check_phone_code('+919800000002', 'right') $$, '42501', null, 'authenticated cannot check a code');
reset role;

set local role service_role;
select is(public.store_phone_code('+919800000006', 'x'), 'ok', 'service role can store a code');
reset role;

select * from finish();
rollback;
