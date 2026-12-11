-- WhatsApp codes for mobile numbers (sign-up 0c, password reset 0b).
-- The server makes a 4-digit code, stores only its HMAC here and sends the
-- code through the client's n8n webhook. Server code only (service role).
--
-- Limits, per phone: a new code at most every 60 s, at most 10 codes and 10
-- wrong tries in a 24-hour window, and a code lasts 5 minutes and works once.
-- The functions lock the row, so parallel requests can't get past the limits.

create table public.phone_codes (
  phone           text primary key check (phone ~ '^\+91[6-9][0-9]{9}$'),
  code_hash       text not null,
  expires_at      timestamptz not null,
  sent_at         timestamptz not null default now(),
  verified_at     timestamptz,                       -- set when the right code is entered
  sends           int not null default 1,            -- codes sent in this window
  failed_attempts int not null default 0,            -- wrong codes in this window
  window_start    timestamptz not null default now()
);

alter table public.phone_codes enable row level security;
revoke all on public.phone_codes from anon, authenticated;
grant all on public.phone_codes to service_role;

-- Stores a new code for a phone. Returns 'ok', 'cooldown' (the last code was
-- sent under 60 s ago and can still be used) or 'limit' (10 codes or 10
-- wrong tries today).
create function public.store_phone_code(p_phone text, p_code_hash text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  r public.phone_codes;
begin
  insert into public.phone_codes (phone, code_hash, expires_at)
  values (p_phone, p_code_hash, now() + interval '5 minutes')
  on conflict (phone) do nothing;
  if found then
    return 'ok';
  end if;

  select * into r from public.phone_codes where phone = p_phone for update;

  if r.window_start < now() - interval '24 hours' then
    r.sends := 0;
    r.failed_attempts := 0;
    r.window_start := now();
  elsif r.sent_at > now() - interval '60 seconds'
        and r.verified_at is null and r.expires_at > now() then
    return 'cooldown';
  elsif r.sends >= 10 or r.failed_attempts >= 10 then
    return 'limit';
  end if;

  update public.phone_codes
  set code_hash = p_code_hash,
      expires_at = now() + interval '5 minutes',
      sent_at = now(),
      verified_at = null,
      sends = r.sends + 1,
      failed_attempts = r.failed_attempts,
      window_start = r.window_start
  where phone = p_phone;
  return 'ok';
end;
$$;

-- Checks a code. Returns 'ok' (marks the phone verified; the code is used
-- up), 'wrong', 'expired' (no code, used, or past 5 minutes) or 'locked'
-- (10 wrong tries today, including this one). A code sent near the end of a
-- window can outlive it; its tries then start the next window's count, so
-- they are never unchecked.
create function public.check_phone_code(p_phone text, p_code_hash text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  r public.phone_codes;
begin
  select * into r from public.phone_codes where phone = p_phone for update;
  if not found then
    return 'expired';
  end if;
  if r.window_start < now() - interval '24 hours' then
    update public.phone_codes
    set sends = 0, failed_attempts = 0, window_start = now()
    where phone = p_phone;
    r.failed_attempts := 0;
  end if;
  if r.failed_attempts >= 10 then
    return 'locked';
  end if;
  if r.verified_at is not null or r.expires_at < now() then
    return 'expired';
  end if;
  if r.code_hash <> p_code_hash then
    update public.phone_codes set failed_attempts = failed_attempts + 1 where phone = p_phone;
    return case when r.failed_attempts + 1 >= 10 then 'locked' else 'wrong' end;
  end if;

  update public.phone_codes set verified_at = now() where phone = p_phone;
  return 'ok';
end;
$$;

revoke execute on function public.store_phone_code(text, text) from public, anon, authenticated;
grant  execute on function public.store_phone_code(text, text) to service_role;
revoke execute on function public.check_phone_code(text, text) from public, anon, authenticated;
grant  execute on function public.check_phone_code(text, text) to service_role;
