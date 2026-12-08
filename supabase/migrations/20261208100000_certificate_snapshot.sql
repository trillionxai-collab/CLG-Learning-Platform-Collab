-- Certificates keep what they certify: the course title, the number of
-- lessons and their total duration, copied when the certificate is issued.
-- Learners can only read published courses and lessons, so reading these
-- through the course would lose them once an admin unpublishes the course or
-- edits its lessons.

alter table public.certificates
  add column course_title     text,
  add column lesson_count     int,
  add column duration_seconds int;

-- Existing certificates get the current figures (the best data there is).
update public.certificates c
  set course_title = co.title,
      lesson_count = coalesce(s.lesson_count, 0),
      duration_seconds = coalesce(s.duration_seconds, 0)
  from public.courses co
  left join lateral (
    select count(*)::int as lesson_count,
           coalesce(sum(l.duration_seconds), 0)::int as duration_seconds
    from public.lessons l
    where l.course_id = co.id and l.status = 'published'
  ) s on true
  where co.id = c.course_id;

alter table public.certificates
  alter column course_title set not null,
  alter column lesson_count set not null,
  alter column duration_seconds set not null;

-- Issues the certificate once every published lesson of the course is
-- complete and snapshots the course title, lesson count and total duration.
-- Returns the credential id (new or existing) or null.
create or replace function public.issue_certificate(user_id uuid, course_id uuid)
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

  insert into public.certificates (
    user_id, course_id, credential_id, name_on_certificate,
    course_title, lesson_count, duration_seconds
  )
    select issue_certificate.user_id,
           issue_certificate.course_id,
           public.format_code('CL-CERT', nextval('public.certificate_no_seq')),
           coalesce(nullif(trim(p.full_name), ''), p.email),
           co.title,
           s.lesson_count,
           s.duration_seconds
    from public.profiles p
    join public.courses co on co.id = issue_certificate.course_id
    cross join lateral (
      select count(*)::int as lesson_count,
             coalesce(sum(l.duration_seconds), 0)::int as duration_seconds
      from public.lessons l
      where l.course_id = issue_certificate.course_id and l.status = 'published'
    ) s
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

revoke execute on function public.issue_certificate(uuid, uuid) from public, anon, authenticated;
grant  execute on function public.issue_certificate(uuid, uuid) to service_role;
