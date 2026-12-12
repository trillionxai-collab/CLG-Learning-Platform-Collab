-- An admin may delete a course even when learners earned its certificate.
-- A certificate keeps its snapshot (course_title, lesson_count,
-- duration_seconds, taken at issue), so it stays valid and viewable; only the
-- link to the deleted course becomes null. Was `on delete restrict`.
alter table public.certificates alter column course_id drop not null;
alter table public.certificates drop constraint certificates_course_id_fkey;
alter table public.certificates
  add constraint certificates_course_id_fkey
  foreign key (course_id) references public.courses (id) on delete set null;

-- The activity feed names the certificate from its snapshot, so a certificate
-- of a deleted course still shows. Unchanged otherwise (grants are kept).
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
            'earned the ' || ce.course_title || ' certificate',
            ce.issued_at
     from public.certificates ce
     join public.profiles p on p.id = ce.user_id
     order by ce.issued_at desc
     limit greatest(lim, 0))
  ) a
  order by a.at desc, a.kind
  limit greatest(lim, 0);
$$;
