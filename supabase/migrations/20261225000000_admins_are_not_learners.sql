-- Admin accounts are not learners: they are left out of the Users list and of
-- every learner number. The one exception is the activity feed's payments,
-- which are money records and stay whoever made them. Nothing is deleted.
-- Signatures are unchanged, so the grants carry over.

create or replace function public.admin_overview_stats()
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
  with learners as (
    select id, created_at from public.profiles where role <> 'admin'
  ),
  lesson_totals as (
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
    join learners n on n.id = lp.user_id
    join public.lessons l on l.id = lp.lesson_id and l.status = 'published'
    join lesson_totals t on t.course_id = l.course_id
    group by lp.user_id, l.course_id, t.total
  )
  select
    (select count(*) from learners)::int,
    (select count(*) from learners where created_at > now() - interval '7 days')::int,
    (select count(distinct pu.user_id)
     from public.purchases pu
     join learners n on n.id = pu.user_id
     where pu.status = 'paid')::int,
    (select count(*) from public.courses where status = 'published')::int,
    (select count(*) from public.lessons where status = 'published')::int,
    (select count(*) from public.lessons where status = 'draft')::int,
    coalesce((select round(avg(pct)) from pairs), 0)::int;
$$;

create or replace function public.admin_recent_activity(lim int)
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
     where p.role <> 'admin'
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
     where lp.completed_at is not null and p.role <> 'admin'
     order by lp.completed_at desc
     limit greatest(lim, 0))
    union all
    (select 'certificate'::text,
            coalesce(nullif(btrim(p.full_name), ''), split_part(p.email, '@', 1)),
            'earned the ' || ce.course_title || ' certificate',
            ce.issued_at
     from public.certificates ce
     join public.profiles p on p.id = ce.user_id
     where p.role <> 'admin'
     order by ce.issued_at desc
     limit greatest(lim, 0))
  ) a
  order by a.at desc, a.kind
  limit greatest(lim, 0);
$$;

create or replace function public.admin_top_courses(lim int)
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
    join public.profiles p on p.id = lp.user_id and p.role <> 'admin'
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

create or replace function public.admin_content_stats()
returns table (kind text, id uuid, total int)
language sql
stable
set search_path = ''
as $$
  select 'lesson'::text, l.id, count(lp.user_id)::int
  from public.lessons l
  left join (
    public.lesson_progress lp
    join public.profiles p on p.id = lp.user_id and p.role <> 'admin'
  ) on lp.lesson_id = l.id
  group by l.id
  union all
  select 'course'::text, c.id, coalesce(e.learners, 0)::int
  from public.courses c
  left join (
    select l.course_id, count(distinct lp.user_id) as learners
    from public.lesson_progress lp
    join public.profiles p on p.id = lp.user_id and p.role <> 'admin'
    join public.lessons l on l.id = lp.lesson_id and l.status = 'published'
    group by l.course_id
  ) e on e.course_id = c.id;
$$;

-- security definer: auth.users is not readable by the service role. It has to
-- be repeated here, or `create or replace` would drop it.
create or replace function public.admin_list_users(p_q text, p_access text, p_lim int, p_off int)
returns table (
  id uuid,
  full_name text,
  email text,
  phone text,
  latest_course_title text,
  latest_course_percent int,
  has_access boolean,
  has_duplicate boolean,
  last_sign_in_at timestamptz,
  total bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with needle as (
    select '%' || replace(replace(replace(btrim(coalesce(p_q, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat
  ),
  base as (
    select p.id,
           p.full_name,
           p.email,
           p.phone,
           p.created_at,
           exists (
             select 1 from public.purchases pu where pu.user_id = p.id and pu.status = 'paid'
           ) as has_access,
           exists (
             select 1 from public.purchases pu where pu.user_id = p.id and pu.status = 'duplicate'
           ) as has_duplicate
    from public.profiles p, needle n
    where p.role <> 'admin'
      and (btrim(coalesce(p_q, '')) = ''
           or p.full_name ilike n.pat
           or p.email ilike n.pat
           or p.phone ilike n.pat)
  ),
  filtered as (
    select * from base b
    where case when p_access = 'paid' then b.has_access
               when p_access = 'free' then not b.has_access
               else true end
  ),
  page as (
    select f.*, count(*) over () as total
    from filtered f
    order by f.created_at desc, f.id
    limit greatest(p_lim, 0) offset greatest(p_off, 0)
  ),
  latest as (
    select distinct on (lp.user_id) lp.user_id, l.course_id
    from public.lesson_progress lp
    join public.lessons l on l.id = lp.lesson_id and l.status = 'published'
    join public.courses c on c.id = l.course_id and c.status = 'published'
    where lp.user_id in (select pg.id from page pg)
    order by lp.user_id, lp.updated_at desc, lp.lesson_id
  )
  select pg.id,
         pg.full_name,
         pg.email,
         pg.phone,
         c.title,
         case when la.course_id is null then null else (
           select floor(
             count(*) filter (where lp2.completed_at is not null) * 100.0 / count(*)
           )::int
           from public.lessons l2
           left join public.lesson_progress lp2 on lp2.lesson_id = l2.id and lp2.user_id = pg.id
           where l2.course_id = la.course_id and l2.status = 'published'
         ) end,
         pg.has_access,
         pg.has_duplicate,
         au.last_sign_in_at,
         pg.total
  from page pg
  left join latest la on la.user_id = pg.id
  left join public.courses c on c.id = la.course_id
  left join auth.users au on au.id = pg.id
  order by pg.created_at desc, pg.id;
$$;
