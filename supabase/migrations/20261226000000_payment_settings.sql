-- The payment switch. While it is off, everyone with a finished sign-up gets
-- all courses free; whoever finished sign-up in that time stays free for good
-- (`profiles.joined_free`). While it is on, everyone else pays the fee once.
-- Starts off. The code that is live before this one keeps working: it asks
-- has_platform_access() and does not know why the answer is yes.

-- One row: the primary key can only be true.
create table public.payment_settings (
  id         boolean primary key default true check (id),
  enabled    boolean not null default false,
  fee_paise  int not null default 19900 check (fee_paise between 100 and 10000000),
  updated_at timestamptz not null default now()
);
insert into public.payment_settings default values;

-- Server only: no policies, and nothing granted to the API roles.
alter table public.payment_settings enable row level security;
revoke all on public.payment_settings from anon, authenticated;
grant all on public.payment_settings to service_role;

create trigger payment_settings_updated_at before update on public.payment_settings
  for each row execute function public.set_updated_at();

-- Learners cannot write it: their update grant on profiles names its columns.
alter table public.profiles add column joined_free boolean not null default false;
update public.profiles set joined_free = true where signup_completed_at is not null;

-- Marks a learner free at the moment sign-up is finished, when payments are
-- off then. Later saves leave the mark as it is.
create function public.mark_joined_free()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.signup_completed_at is not null
     and (tg_op = 'INSERT' or old.signup_completed_at is null)
     and not (select s.enabled from public.payment_settings s)
  then
    new.joined_free := true;
  end if;
  return new;
end;
$$;
revoke execute on function public.mark_joined_free() from public, anon, authenticated;

create trigger profiles_mark_joined_free before insert or update of signup_completed_at on public.profiles
  for each row execute function public.mark_joined_free();

-- Admin, or has a paid purchase, or finished sign-up and either joined while
-- payments were off or payments are off now. The grants carry over.
create or replace function public.has_platform_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin()
    or exists (
      select 1 from public.purchases
      where user_id = (select auth.uid()) and status = 'paid'
    )
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.signup_completed_at is not null
        and (p.joined_free or not (select s.enabled from public.payment_settings s))
    );
$$;

-- The admin list also says who joined free. `has_access` still means a paid
-- purchase. A new result column needs a drop, so the grants are repeated.
-- security definer: auth.users is not readable by the service role.
drop function public.admin_list_users(text, text, int, int);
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
  total bigint,
  joined_free boolean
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
           p.joined_free,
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
         pg.total,
         pg.joined_free
  from page pg
  left join latest la on la.user_id = pg.id
  left join public.courses c on c.id = la.course_id
  left join auth.users au on au.id = pg.id
  order by pg.created_at desc, pg.id;
$$;

revoke execute on function public.admin_list_users(text, text, int, int) from public, anon, authenticated;
grant  execute on function public.admin_list_users(text, text, int, int) to service_role;
