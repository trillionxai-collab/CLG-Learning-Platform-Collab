-- Sign-up does not check the email, so it may be a mistyped address that
-- belongs to a stranger. That stranger can ask Supabase for a sign-in or reset
-- code directly, without the app. Until the email is proven, a code or link
-- must not open the account: the token hook refuses every new session except
-- a password sign-in.
--
-- The server still signs people in with a one-time token after a WhatsApp
-- code, and checks the code that proves the email. For those moments it sets
-- code_sign_in_until (service role only: the column is not in the learners'
-- update grant).
alter table public.profiles add column code_sign_in_until timestamptz;

create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  p_role text;
  p_signup_completed_at timestamptz;
  p_email_verified_at timestamptz;
  p_code_sign_in_until timestamptz;
begin
  select p.role, p.signup_completed_at, p.email_verified_at, p.code_sign_in_until
    into p_role, p_signup_completed_at, p_email_verified_at, p_code_sign_in_until
    from public.profiles p
    where p.id = (event ->> 'user_id')::uuid;

  -- Unfinished sign-ups pass: such an account can open nothing in the app.
  if p_signup_completed_at is not null
     and p_email_verified_at is null
     and coalesce(event ->> 'authentication_method', '') not in ('password', 'token_refresh')
     and coalesce(p_code_sign_in_until, '-infinity') <= now()
  then
    return jsonb_build_object(
      'error', jsonb_build_object('http_code', 403, 'message', 'Verify your email first.')
    );
  end if;

  return jsonb_set(
    event,
    '{claims}',
    coalesce(event -> 'claims', '{}'::jsonb)
      || jsonb_build_object(
           'user_role', coalesce(p_role, 'learner'),
           'signup_complete', p_signup_completed_at is not null
         )
  );
end;
$$;
