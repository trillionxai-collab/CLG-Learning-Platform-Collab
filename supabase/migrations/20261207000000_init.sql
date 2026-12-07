-- Phase 1 schema: tables, functions, triggers, RLS, grants, buckets.
-- Every function uses `set search_path = ''` and fully qualified names.

-- ===========================================================================
-- Tables
-- ===========================================================================

-- One row per auth user. Created by a trigger on auth.users.
create table public.profiles (
  id                  uuid primary key references auth.users (id) on delete cascade,
  email               text not null unique,              -- copied from auth.users by trigger, lower-case
  full_name           text,
  phone               text unique                        -- E.164, unverified in Phase 1
                      check (phone ~ '^\+91[6-9][0-9]{9}$'),
  avatar_path         text,                              -- private bucket 'avatars'
  role                text not null default 'learner' check (role in ('learner', 'admin')),
  lesson_reminders    boolean not null default true,
  signup_completed_at timestamptz,                       -- null until 0d is done
  created_at          timestamptz not null default now()
);

create table public.courses (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique,
  title          text not null,
  description    text not null default '',
  topic          text not null,                          -- feeds the Discover chips
  thumbnail_path text,                                   -- public bucket 'thumbnails'
  status         text not null default 'draft' check (status in ('draft', 'published')),
  sort_order     int  not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table public.lessons (
  id               uuid primary key default gen_random_uuid(),
  course_id        uuid not null references public.courses (id) on delete cascade,
  position         int  not null,
  title            text not null,
  description      text not null default '',
  bunny_video_id   text not null unique,
  duration_seconds int  not null default 0,              -- from Bunny `length` at publish
  thumbnail_path   text,                                 -- public bucket 'thumbnails'
  status           text not null default 'draft' check (status in ('draft', 'published')),
  is_free_preview  boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index lessons_course_position on public.lessons (course_id, position);
create unique index lessons_one_free_preview on public.lessons (course_id) where is_free_preview;

create table public.resources (
  id             uuid primary key default gen_random_uuid(),
  course_id      uuid references public.courses (id) on delete cascade,   -- null = standalone
  lesson_id      uuid references public.lessons (id) on delete set null,
  title          text not null,
  type           text not null check (type in ('pdf', 'poster', 'worksheet', 'audio')),
  description    text not null default '',
  file_path      text not null,                          -- private bucket 'resources'
  file_name      text not null,
  size_bytes     bigint not null check (size_bytes > 0 and size_bytes <= 1073741824),
  cover_path     text,                                   -- public bucket 'thumbnails'
  allow_download boolean not null default true,
  status         text not null default 'draft' check (status in ('draft', 'published')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index resources_course on public.resources (course_id);
create index resources_lesson on public.resources (lesson_id);

create sequence public.receipt_no_seq;
create table public.purchases (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.profiles (id) on delete restrict,  -- payment records are kept
  razorpay_order_id   text not null unique,
  razorpay_payment_id text unique,
  amount_paise        int  not null check (amount_paise > 0),
  status              text not null default 'created' check (status in ('created', 'paid', 'duplicate')),
  receipt_no          text unique,                       -- set when paid: CL-2026-000001
  method              text,                              -- upi / card / netbanking …
  created_at          timestamptz not null default now(),
  paid_at             timestamptz
);
create index purchases_user on public.purchases (user_id);
create unique index purchases_one_paid_per_user on public.purchases (user_id) where status = 'paid';

create table public.lesson_progress (
  user_id         uuid not null references public.profiles (id) on delete cascade,
  lesson_id       uuid not null references public.lessons (id) on delete cascade,
  watched_until   int  not null default 0,               -- furthest second reached by playing; skips don't count
  seconds_watched int  not null default 0,               -- real play time, for the "Learned" stat
  last_position   int  not null default 0,               -- resume point
  completed_at    timestamptz,
  updated_at      timestamptz not null default now(),
  primary key (user_id, lesson_id)
);
create index lesson_progress_lesson on public.lesson_progress (lesson_id);

create table public.saved_items (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  course_id  uuid references public.courses (id) on delete cascade,
  lesson_id  uuid references public.lessons (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (num_nonnulls(course_id, lesson_id) = 1),
  unique (user_id, course_id),
  unique (user_id, lesson_id)
);

create sequence public.certificate_no_seq;
create table public.certificates (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.profiles (id) on delete cascade,
  course_id           uuid not null references public.courses (id) on delete restrict,  -- unpublish instead of delete
  credential_id       text not null unique,              -- CL-CERT-2026-000001
  name_on_certificate text not null,
  issued_at           timestamptz not null default now(),
  unique (user_id, course_id)
);

-- ===========================================================================
-- Functions
-- ===========================================================================

-- Role check for RLS. security definer so it can read profiles past RLS.
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

-- Admin, or has a paid purchase. Phase 2 adds approved partners.
create function public.has_platform_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or exists (
    select 1 from public.purchases
    where user_id = (select auth.uid()) and status = 'paid'
  );
$$;

-- prefix-YYYY-NNNNNN. The year is the current year in India. Zero-padded to
-- 6 digits; 7+ digits print in full.
create function public.format_code(prefix text, n bigint)
returns text
language sql
stable
set search_path = ''
as $$
  select prefix || '-' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY') || '-'
    || lpad(n::text, greatest(6, length(n::text)), '0');
$$;

-- Trigger: new auth user -> profile.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email) values (new.id, lower(new.email));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Trigger: auth email change -> profile email.
create function public.sync_user_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = lower(new.email) where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function public.sync_user_email();

-- Trigger: updated_at = now() on courses, lessons, resources.
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger courses_updated_at before update on public.courses
  for each row execute function public.set_updated_at();
create trigger lessons_updated_at before update on public.lessons
  for each row execute function public.set_updated_at();
create trigger resources_updated_at before update on public.resources
  for each row execute function public.set_updated_at();

-- Auth hook: adds user_role and signup_complete claims. Runs as
-- supabase_auth_admin (not security definer, per Supabase docs).
create function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  p_role text;
  p_signup_completed_at timestamptz;
begin
  select p.role, p.signup_completed_at
    into p_role, p_signup_completed_at
    from public.profiles p
    where p.id = (event ->> 'user_id')::uuid;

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

-- Razorpay payment -> purchase. Called by the webhook and the verify route
-- (service role). Returns 'unknown_order', 'already_recorded', 'paid' or
-- 'duplicate' (the user already had a paid purchase).
create function public.mark_purchase_paid(order_id text, payment_id text, method text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_status text;
  v_constraint text;
begin
  select p.id, p.status into v_id, v_status
    from public.purchases p
    where p.razorpay_order_id = mark_purchase_paid.order_id
    for update;

  if v_id is null then
    return 'unknown_order';
  end if;
  if v_status in ('paid', 'duplicate') then
    return 'already_recorded';
  end if;

  begin
    update public.purchases p
      set status = 'paid',
          razorpay_payment_id = mark_purchase_paid.payment_id,
          method = mark_purchase_paid.method,
          paid_at = now(),
          receipt_no = public.format_code('CL', nextval('public.receipt_no_seq'))
      where p.id = v_id;
    return 'paid';
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint is distinct from 'purchases_one_paid_per_user' then
      raise;
    end if;
  end;

  update public.purchases p
    set status = 'duplicate',
        razorpay_payment_id = mark_purchase_paid.payment_id,
        method = mark_purchase_paid.method,
        paid_at = now()
    where p.id = v_id;
  return 'duplicate';
end;
$$;

-- Issues the certificate once every published lesson of the course is
-- complete. Returns the credential id (new or existing) or null.
create function public.issue_certificate(user_id uuid, course_id uuid)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_credential text;
begin
  select c.credential_id into v_credential
    from public.certificates c
    where c.user_id = issue_certificate.user_id and c.course_id = issue_certificate.course_id;
  if v_credential is not null then
    return v_credential;
  end if;

  -- Needs at least one published lesson, and none of them incomplete.
  if not exists (
    select 1 from public.lessons l
    where l.course_id = issue_certificate.course_id and l.status = 'published'
  ) or exists (
    select 1 from public.lessons l
    where l.course_id = issue_certificate.course_id
      and l.status = 'published'
      and not exists (
        select 1 from public.lesson_progress lp
        where lp.user_id = issue_certificate.user_id
          and lp.lesson_id = l.id
          and lp.completed_at is not null
      )
  ) then
    return null;
  end if;

  insert into public.certificates (user_id, course_id, credential_id, name_on_certificate)
    select issue_certificate.user_id,
           issue_certificate.course_id,
           public.format_code('CL-CERT', nextval('public.certificate_no_seq')),
           coalesce(nullif(trim(p.full_name), ''), p.email)
    from public.profiles p
    where p.id = issue_certificate.user_id
    on conflict on constraint certificates_user_id_course_id_key do nothing
    returning credential_id into v_credential;

  if v_credential is null then
    -- Lost a race with a concurrent call (or no profile): read what is there.
    select c.credential_id into v_credential
      from public.certificates c
      where c.user_id = issue_certificate.user_id and c.course_id = issue_certificate.course_id;
  end if;
  return v_credential;
end;
$$;

-- Function privileges. Supabase grants execute on new public functions to
-- anon and authenticated by default, so revoke from them explicitly.
revoke execute on function public.is_admin() from public, anon;
grant  execute on function public.is_admin() to authenticated, service_role;

revoke execute on function public.has_platform_access() from public, anon;
grant  execute on function public.has_platform_access() to authenticated, service_role;

revoke execute on function public.format_code(text, bigint) from public, anon, authenticated;
grant  execute on function public.format_code(text, bigint) to service_role;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.sync_user_email() from public, anon, authenticated;
revoke execute on function public.set_updated_at() from public, anon, authenticated;

revoke execute on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;
grant  execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;

revoke execute on function public.mark_purchase_paid(text, text, text) from public, anon, authenticated;
grant  execute on function public.mark_purchase_paid(text, text, text) to service_role;

revoke execute on function public.issue_certificate(uuid, uuid) from public, anon, authenticated;
grant  execute on function public.issue_certificate(uuid, uuid) to service_role;

-- ===========================================================================
-- Table privileges
-- ===========================================================================

-- Start from nothing for the API roles, then grant exactly what RLS allows.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- anon gets select on content tables so queries return 0 rows (no anon
-- policies) instead of a permission error.
grant select on public.courses, public.lessons, public.resources to anon;

grant select, insert, update, delete on public.courses, public.lessons, public.resources to authenticated;
grant select on public.profiles, public.purchases, public.lesson_progress, public.certificates to authenticated;
grant update (full_name, avatar_path, lesson_reminders) on public.profiles to authenticated;
grant select, insert, delete on public.saved_items to authenticated;

-- Token hook.
grant usage on schema public to supabase_auth_admin;
grant select on public.profiles to supabase_auth_admin;

-- ===========================================================================
-- Row-level security
-- ===========================================================================

alter table public.profiles        enable row level security;
alter table public.courses         enable row level security;
alter table public.lessons         enable row level security;
alter table public.resources       enable row level security;
alter table public.purchases       enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.saved_items     enable row level security;
alter table public.certificates    enable row level security;

-- profiles
create policy "profiles: select own, admin all" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
create policy "profiles: update own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
create policy "profiles: token hook reads all" on public.profiles
  for select to supabase_auth_admin
  using (true);

-- courses
create policy "courses: select published, admin all" on public.courses
  for select to authenticated
  using (status = 'published' or (select public.is_admin()));
create policy "courses: admin insert" on public.courses
  for insert to authenticated
  with check ((select public.is_admin()));
create policy "courses: admin update" on public.courses
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
create policy "courses: admin delete" on public.courses
  for delete to authenticated
  using ((select public.is_admin()));

-- lessons
create policy "lessons: select published in published course, admin all" on public.lessons
  for select to authenticated
  using (
    (select public.is_admin())
    or (
      status = 'published'
      and exists (
        select 1 from public.courses c
        where c.id = lessons.course_id and c.status = 'published'
      )
    )
  );
create policy "lessons: admin insert" on public.lessons
  for insert to authenticated
  with check ((select public.is_admin()));
create policy "lessons: admin update" on public.lessons
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
create policy "lessons: admin delete" on public.lessons
  for delete to authenticated
  using ((select public.is_admin()));

-- resources
create policy "resources: select published, admin all" on public.resources
  for select to authenticated
  using (
    (select public.is_admin())
    or (
      status = 'published'
      and (
        course_id is null
        or exists (
          select 1 from public.courses c
          where c.id = resources.course_id and c.status = 'published'
        )
      )
    )
  );
create policy "resources: admin insert" on public.resources
  for insert to authenticated
  with check ((select public.is_admin()));
create policy "resources: admin update" on public.resources
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
create policy "resources: admin delete" on public.resources
  for delete to authenticated
  using ((select public.is_admin()));

-- purchases, lesson_progress, certificates: read own (admin all). Writes are
-- service role only (no grants, no policies).
create policy "purchases: select own, admin all" on public.purchases
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "lesson_progress: select own, admin all" on public.lesson_progress
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "certificates: select own, admin all" on public.certificates
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- saved_items
create policy "saved_items: select own, admin all" on public.saved_items
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "saved_items: insert own" on public.saved_items
  for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "saved_items: delete own" on public.saved_items
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ===========================================================================
-- Storage buckets and policies
-- ===========================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('thumbnails', 'thumbnails', true,  2097152,    array['image/jpeg', 'image/png', 'image/webp']),
  ('resources',  'resources',  false, 1073741824, array['application/pdf', 'image/png', 'image/jpeg', 'audio/mpeg']),
  ('avatars',    'avatars',    false, 2097152,    array['image/jpeg', 'image/png', 'image/webp']);

-- thumbnails: public reads go through the CDN URL. Admin writes. Admin select
-- is needed because the Storage API selects an object before deleting it.
create policy "thumbnails: admin select" on storage.objects
  for select to authenticated
  using (bucket_id = 'thumbnails' and (select public.is_admin()));
create policy "thumbnails: admin insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'thumbnails' and (select public.is_admin()));
create policy "thumbnails: admin delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'thumbnails' and (select public.is_admin()));

-- resources: admin only. Learners get signed URLs from the server.
create policy "resources: admin select" on storage.objects
  for select to authenticated
  using (bucket_id = 'resources' and (select public.is_admin()));
create policy "resources: admin insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'resources' and (select public.is_admin()));
create policy "resources: admin delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'resources' and (select public.is_admin()));

-- avatars: owner inside folder {uid}/; admin can read all.
create policy "avatars: owner or admin select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.is_admin())
    )
  );
create policy "avatars: owner insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
create policy "avatars: owner delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
