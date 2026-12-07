-- Admin overview (AD1): KPI tiles, recent activity feed, top courses.
-- Read-only aggregates for server code. Not security definer: the service
-- role already bypasses RLS, and nobody else may execute them.

-- Tiles. avg_completion_percent is the mean completion over (user, course)
-- pairs with any progress on a published lesson; a pair's completion is its
-- completed published lessons over all published lessons of the course.
create function public.admin_overview_stats()
returns table (
  total_users int,
  new_this_week int,
  paid_users int,
  published_courses int,
  published_lessons int,
  draft_lessons int,
  avg_completion_percent int
)
language sql
stable
set search_path = ''
as $$
  with lesson_totals as (
    select l.course_id, count(*) as total
    from public.lessons l
    where l.status = 'published'
    group by l.course_id
  ),
  pairs as (
    select lp.user_id,
           l.course_id,
           count(*) filter (where lp.completed_at is not null) * 100.0 / t.total as pct
    from public.lesson_progress lp
    join public.lessons l on l.id = lp.lesson_id and l.status = 'published'
    join lesson_totals t on t.course_id = l.course_id
    group by lp.user_id, l.course_id, t.total
  )
  select
    (select count(*) from public.profiles)::int,
    (select count(*) from public.profiles where created_at > now() - interval '7 days')::int,
    (select count(distinct user_id) from public.purchases where status = 'paid')::int,
    (select count(*) from public.courses where status = 'published')::int,
    (select count(*) from public.lessons where status = 'published')::int,
    (select count(*) from public.lessons where status = 'draft')::int,
    coalesce((select round(avg(pct)) from pairs), 0)::int;
$$;

-- Newest first: signups, payments (including double charges), lesson
-- completions and certificates. actor_name is the profile name, or the email
-- local part when there is none.
create function public.admin_recent_activity(lim int)
returns table (kind text, actor_name text, text text, at timestamptz)
language sql
stable
set search_path = ''
as $$
  select a.kind, a.actor_name, a.text, a.at
  from (
    (select 'signup'::text as kind,
            coalesce(nullif(btrim(p.full_name), ''), split_part(p.email, '@', 1)) as actor_name,
            'signed up'::text as text,
            p.created_at as at
     from public.profiles p
     order by p.created_at desc
     limit greatest(lim, 0))
    union all
    (select case when pu.status = 'duplicate' then 'duplicate_payment' else 'payment' end,
            coalesce(nullif(btrim(p.full_name), ''), split_part(p.email, '@', 1)),
            case when pu.status = 'duplicate'
                 then 'paid twice, refund manually'
                 else 'paid the ₹' || trim_scale(pu.amount_paise / 100.0)::text || ' platform fee'
            end,
            pu.paid_at
     from public.purchases pu
     join public.profiles p on p.id = pu.user_id
     where pu.paid_at is not null and pu.status in ('paid', 'duplicate')
     order by pu.paid_at desc
     limit greatest(lim, 0))
    union all
    (select 'completion'::text,
            coalesce(nullif(btrim(p.full_name), ''), split_part(p.email, '@', 1)),
            'completed ' || l.title,
            lp.completed_at
     from public.lesson_progress lp
     join public.profiles p on p.id = lp.user_id
     join public.lessons l on l.id = lp.lesson_id
     where lp.completed_at is not null
     order by lp.completed_at desc
     limit greatest(lim, 0))
    union all
    (select 'certificate'::text,
            coalesce(nullif(btrim(p.full_name), ''), split_part(p.email, '@', 1)),
            'earned the ' || c.title || ' certificate',
            ce.issued_at
     from public.certificates ce
     join public.profiles p on p.id = ce.user_id
     join public.courses c on c.id = ce.course_id
     order by ce.issued_at desc
     limit greatest(lim, 0))
  ) a
  order by a.at desc, a.kind
  limit greatest(lim, 0);
$$;

-- Published courses ranked by learners with progress. A learner counts when
-- they have any progress on a published lesson; avg_completion_percent is the
-- mean of their completion of the course (published lessons only), rounded.
create function public.admin_top_courses(lim int)
returns table (
  id uuid,
  slug text,
  title text,
  thumbnail_path text,
  lesson_count int,
  learners int,
  avg_completion_percent int
)
language sql
stable
set search_path = ''
as $$
  with lesson_totals as (
    select l.course_id, count(*) as total
    from public.lessons l
    where l.status = 'published'
    group by l.course_id
  ),
  pairs as (
    select lp.user_id,
           l.course_id,
           count(*) filter (where lp.completed_at is not null) * 100.0 / t.total as pct
    from public.lesson_progress lp
    join public.lessons l on l.id = lp.lesson_id and l.status = 'published'
    join lesson_totals t on t.course_id = l.course_id
    group by lp.user_id, l.course_id, t.total
  ),
  per_course as (
    select course_id, count(*) as learners, round(avg(pct)) as avg_pct
    from pairs
    group by course_id
  )
  select c.id,
         c.slug,
         c.title,
         c.thumbnail_path,
         coalesce(t.total, 0)::int,
         coalesce(pc.learners, 0)::int,
         coalesce(pc.avg_pct, 0)::int
  from public.courses c
  left join lesson_totals t on t.course_id = c.id
  left join per_course pc on pc.course_id = c.id
  where c.status = 'published'
  order by coalesce(pc.learners, 0) desc, c.sort_order, c.created_at
  limit greatest(lim, 0);
$$;

-- Supabase grants execute on new public functions to anon and authenticated
-- by default, so revoke from them explicitly.
revoke execute on function public.admin_overview_stats() from public, anon, authenticated;
grant  execute on function public.admin_overview_stats() to service_role;

revoke execute on function public.admin_recent_activity(int) from public, anon, authenticated;
grant  execute on function public.admin_recent_activity(int) to service_role;

revoke execute on function public.admin_top_courses(int) from public, anon, authenticated;
grant  execute on function public.admin_top_courses(int) to service_role;
