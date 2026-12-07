-- Admin users (AD3): the learner list with search, access filter and paging.
-- Server code only (service role): nobody else may execute it.

-- One page of users, newest sign-ups first, and the total number matching
-- the filters on every row (0 rows means an empty page: ask page 1 for the
-- total).
--   p_q       matches full_name, email and phone with ilike; % and _ in the
--             text are matched literally.
--   p_access  'paid' = has platform access (an admin, or a paid purchase,
--             like has_platform_access()), 'free' = the rest, anything else = all.
--   latest course = the course of the user's most recently updated
--             lesson_progress row on a published lesson of a published
--             course; percent = floor(completed published lessons * 100 /
--             published lessons), as courseProgress() in src/lib/progress.ts.
--   has_duplicate = a `duplicate` purchase exists (charged twice, refund by hand).
--
-- security definer: auth.users is not readable by the service role, and
-- last_sign_in_at lives there. The function is read-only, takes no user
-- identity from the caller and returns only the columns below; execute is
-- revoked from everyone but service_role.
create function public.admin_list_users(p_q text, p_access text, p_lim int, p_off int)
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
           (p.role = 'admin' or exists (
              select 1 from public.purchases pu where pu.user_id = p.id and pu.status = 'paid'
            )) as has_access,
           exists (
             select 1 from public.purchases pu where pu.user_id = p.id and pu.status = 'duplicate'
           ) as has_duplicate
    from public.profiles p, needle n
    where btrim(coalesce(p_q, '')) = ''
       or p.full_name ilike n.pat
       or p.email ilike n.pat
       or p.phone ilike n.pat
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

-- Supabase grants execute on new public functions to anon and authenticated
-- by default, so revoke from them explicitly.
revoke execute on function public.admin_list_users(text, text, int, int) from public, anon, authenticated;
grant  execute on function public.admin_list_users(text, text, int, int) to service_role;
