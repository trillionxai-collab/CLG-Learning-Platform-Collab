-- Sign-up no longer verifies the email. `email_verified_at` says whether the
-- address was proven with a code (null = not yet). Learners can read it but
-- not write it: the column is not in their update grant.
alter table public.profiles add column email_verified_at timestamptz;

-- Everyone who exists today verified their email by code under the old flow.
update public.profiles p
   set email_verified_at = coalesce(u.email_confirmed_at, now())
  from auth.users u
 where u.id = p.id;
