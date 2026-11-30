-- Admin allowlist: only the accounts on a list can use the CMS.
--
-- Before this, being signed in was the only test, and sign-ups were open.
-- Anyone could register, confirm their email and then change any page of the
-- website or read every membership application (names, dates of birth,
-- addresses, phone numbers and emergency contacts). This file:
--
--   1. creates public.admin_users, the list of accounts allowed into the CMS,
--      and adds the addresses in the EDIT HERE list below to it;
--   2. adds public.is_admin(), which says whether the person asking is on it;
--   3. lets only admins add, change or delete rows in the CMS tables, and read
--      or handle membership applications. Everyone can still read the public
--      content, and anyone can still send in an application;
--   4. does the same for uploads to the `media` storage bucket;
--   5. finishes with a report: anything still open, who can use the CMS,
--      which other accounts exist, and every rule it removed or turned on.
--
-- How to run it
--   * Turn off public sign-ups first: Supabase dashboard > Authentication >
--     Sign In / Providers > "Allow new users to sign up" off.
--   * Put the right email addresses in the EDIT HERE list.
--   * Paste the whole file into the SQL editor for project omwtfedbyvnbvbrmmbhc
--     and run it as the default postgres role. The report is the result table.
--   * Only then deploy the website change (src/proxy.ts and the login page).
--     The website asks is_admin() before opening /admin and turns everyone
--     away while it does not exist yet.
--
-- Safe to run again, and worth doing: after adding an address to the list,
-- and after any later migration that creates a CMS table with "any signed-in
-- user can edit" rules. 20261118000000_club_directors.sql is one: if it runs
-- after this file, run this file again (the report flags it until you do).
--
-- It only ever adds admins. To take someone off the list:
--
--   delete from public.admin_users
--   where user_id = (select id from auth.users where lower(email) = 'them@example.com');
--
-- If no address in the list belongs to an account, it stops with an error
-- before touching any access rule, so it cannot lock everyone out.
--
-- The existing rules were never written down in this repository, so they are
-- found and replaced by looking them up rather than by name. Only the rules
-- that allow changes are replaced; who can read what is left exactly as it
-- was, apart from membership applications.


-- ===========================================================================
-- EDIT HERE: the email address of every account that should be able to use
-- the CMS, one per line, each as ('address'), separated by commas.
-- Accounts are looked up by email when this runs, never by a fixed id.
-- ===========================================================================
drop table if exists pg_temp.sigc_admin_emails;
create temporary table sigc_admin_emails (email text not null);
insert into pg_temp.sigc_admin_emails (email) values
  ('admin@sigc.test')
  -- , ('another.admin@example.com')
;


-- 1. The list of admins ------------------------------------------------------

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

comment on table public.admin_users is
  'Accounts allowed to use the website CMS at /admin. Deleting a user under Authentication removes them from here too.';

-- Row level security with no policies at all, on purpose: nobody can read or
-- change the list through the website or its API, so nobody can add
-- themselves to it. It is managed from the Supabase dashboard, and
-- is_admin() below reads it with its owner's rights. (The security advisor
-- notes "RLS enabled, no policy" for this table; that is the intent.)
alter table public.admin_users enable row level security;
revoke all on table public.admin_users from anon, authenticated;

insert into public.admin_users (user_id)
select u.id
from auth.users u
where lower(u.email) in (select lower(trim(e.email)) from pg_temp.sigc_admin_emails e)
on conflict (user_id) do nothing;

-- Stop here, before any access rule changes, if nobody could use the CMS.
do $$
begin
  if not exists (select 1 from public.admin_users) then
    raise exception 'None of the addresses in the EDIT HERE list belongs to an account, so nobody would be able to use the CMS. No access rules were changed.'
      using hint = 'Check the spelling, or create the account first (Authentication > Users > Add user), then run this file again.';
  end if;
end $$;


-- 2. is_admin() --------------------------------------------------------------

-- SECURITY DEFINER so that it can read admin_users, which its callers cannot.
-- The empty search_path means nothing a caller creates can stand in for the
-- objects it uses, which is also why every name inside is written in full.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users where user_id = (select auth.uid())
  );
$$;

comment on function public.is_admin() is
  'True when the signed-in user is listed in public.admin_users. Used by the access rules on every CMS table and the media bucket, and by the website before it opens /admin.';

-- Signed-in users need it: the rules run it on their behalf and the website
-- asks it directly. Every rule that calls it applies to signed-in users only,
-- so visitors never need it.
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;


-- What the steps below remove, turn on or skip, for the report at the end.
drop table if exists pg_temp.sigc_changes;
create temporary table sigc_changes (
  section text not null default 'Changed',
  target text not null,
  rule text,
  change text not null
);


-- 3. CMS tables: everyone reads, only admins change --------------------------

do $$
declare
  cms_tables constant text[] := array[
    'events', 'green_fees', 'cart_hire', 'holes', 'course_rules',
    'competitions', 'news', 'sponsors', 'membership_types', 'home_slides',
    'gallery_images', 'site_settings', 'documents', 'directors'
  ];
  t text;
  rls_on boolean;
  p record;
  who text;
  read_rule text;
begin
  if not exists (select 1 from public.admin_users) then
    raise exception 'No admins are listed, so the access rules were left as they were.';
  end if;

  foreach t in array cms_tables loop
    select c.relrowsecurity into rls_on
    from pg_class c
    where c.oid = to_regclass(format('public.%I', t));

    if rls_on is null then
      insert into pg_temp.sigc_changes (section, target, change) values
        ('Skipped', 'public.' || t, 'does not exist yet: run this file again once it does');
      continue;
    end if;

    -- Without row level security no rule applies at all, and anyone holding
    -- the public key can change the table. Turn it on, and keep the table
    -- readable by everyone, as it was.
    if not rls_on then
      execute format('alter table public.%I enable row level security', t);
      execute format('drop policy if exists "Anyone can read" on public.%I', t);
      execute format('create policy "Anyone can read" on public.%I for select to anon, authenticated using (true)', t);
      insert into pg_temp.sigc_changes (target, rule, change) values
        ('public.' || t, 'Anyone can read',
         'row level security was OFF, so anyone could change this table: turned it on and kept public reading');
    end if;

    -- Every rule that allows a change, whatever it is called.
    for p in
      select pol.policyname, pol.cmd, pol.roles, pol.qual, pol.with_check, pol.permissive
      from pg_policies pol
      where pol.schemaname = 'public' and pol.tablename = t and pol.cmd <> 'SELECT'
    loop
      who := (select string_agg(quote_ident(x.r::text), ', ') from unnest(p.roles) as x(r));

      -- A FOR ALL rule allows reading as well as changing. Keep the reading
      -- part exactly as it was, so nothing disappears from the website.
      if p.cmd = 'ALL' and p.qual is not null then
        read_rule := left(p.policyname, 55) || ' (read)';
        execute format('drop policy if exists %I on public.%I', read_rule, t);
        execute format('create policy %I on public.%I as %s for select to %s using (%s)',
                       read_rule, t, p.permissive, who, p.qual);
        insert into pg_temp.sigc_changes (target, rule, change) values
          ('public.' || t, read_rule, format('kept the reading part of "%s"', p.policyname));
      end if;

      execute format('drop policy %I on public.%I', p.policyname, t);
      if p.policyname not like 'CMS admins can %' then
        insert into pg_temp.sigc_changes (target, rule, change) values
          ('public.' || t, p.policyname,
           format('removed: %s for %s when %s', lower(p.cmd), who, coalesce(p.with_check, p.qual, 'true')));
      end if;
    end loop;

    -- (select ...) runs is_admin() once per query instead of once per row.
    execute format('create policy "CMS admins can insert" on public.%I for insert to authenticated with check ((select public.is_admin()))', t);
    execute format('create policy "CMS admins can update" on public.%I for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t);
    execute format('create policy "CMS admins can delete" on public.%I for delete to authenticated using ((select public.is_admin()))', t);
  end loop;
end $$;


-- 4. Membership applications: anyone can apply, only admins can see them -----

do $$
declare
  p record;
  who text;
begin
  if not exists (select 1 from public.admin_users) then
    raise exception 'No admins are listed, so the access rules were left as they were.';
  end if;

  if to_regclass('public.membership_applications') is null then
    insert into pg_temp.sigc_changes (section, target, change) values
      ('Skipped', 'public.membership_applications', 'does not exist');
    return;
  end if;

  if not (select c.relrowsecurity from pg_class c where c.oid = 'public.membership_applications'::regclass) then
    insert into pg_temp.sigc_changes (target, change) values
      ('public.membership_applications',
       'row level security was OFF, so anyone could read every application: turned it on');
  end if;
  alter table public.membership_applications enable row level security;

  -- Clear every rule on the table, reading included, then add back exactly
  -- the four it needs.
  for p in
    select pol.policyname, pol.cmd, pol.roles, pol.qual, pol.with_check
    from pg_policies pol
    where pol.schemaname = 'public' and pol.tablename = 'membership_applications'
  loop
    who := (select string_agg(quote_ident(x.r::text), ', ') from unnest(p.roles) as x(r));
    execute format('drop policy %I on public.membership_applications', p.policyname);
    if p.policyname not in ('Anyone can send in an application', 'CMS admins can read applications',
                            'CMS admins can update', 'CMS admins can delete') then
      insert into pg_temp.sigc_changes (target, rule, change) values
        ('public.membership_applications', p.policyname,
         format('removed: %s for %s when %s', lower(p.cmd), who, coalesce(p.qual, p.with_check, 'true')));
    end if;
  end loop;

  -- The membership form on the website, whether or not the person filling it
  -- in happens to be signed in.
  create policy "Anyone can send in an application" on public.membership_applications
    for insert to anon, authenticated
    with check (true);

  create policy "CMS admins can read applications" on public.membership_applications
    for select to authenticated
    using ((select public.is_admin()));

  create policy "CMS admins can update" on public.membership_applications
    for update to authenticated
    using ((select public.is_admin()))
    with check ((select public.is_admin()));

  create policy "CMS admins can delete" on public.membership_applications
    for delete to authenticated
    using ((select public.is_admin()));
end $$;


-- 5. The media bucket: only admins upload, replace or delete -----------------

-- Rules on storage.objects cover every bucket, so this only touches rules
-- that name the media bucket and rules that name no bucket at all (those
-- reach media too). Reading is left alone: media is a public bucket, and its
-- files are served to the website without any rule.
do $$
declare
  p record;
  who text;
  read_rule text;
begin
  if not exists (select 1 from public.admin_users) then
    raise exception 'No admins are listed, so the access rules were left as they were.';
  end if;

  for p in
    select pol.policyname, pol.cmd, pol.roles, pol.qual, pol.with_check, pol.permissive
    from pg_policies pol
    where pol.schemaname = 'storage' and pol.tablename = 'objects'
      and pol.cmd <> 'SELECT'
      and (concat(pol.qual, ' ', pol.with_check) like '%''media''%'
           or concat(pol.qual, ' ', pol.with_check) not like '%bucket_id%')
  loop
    who := (select string_agg(quote_ident(x.r::text), ', ') from unnest(p.roles) as x(r));

    if p.cmd = 'ALL' and p.qual is not null then
      read_rule := left(p.policyname, 55) || ' (read)';
      execute format('drop policy if exists %I on storage.objects', read_rule);
      execute format('create policy %I on storage.objects as %s for select to %s using (%s)',
                     read_rule, p.permissive, who, p.qual);
      insert into pg_temp.sigc_changes (target, rule, change) values
        ('storage.objects', read_rule, format('kept the reading part of "%s"', p.policyname));
    end if;

    execute format('drop policy %I on storage.objects', p.policyname);
    if p.policyname not like 'CMS admins can %' then
      insert into pg_temp.sigc_changes (target, rule, change) values
        ('storage.objects', p.policyname,
         format('removed: %s for %s when %s', lower(p.cmd), who, coalesce(p.with_check, p.qual, 'true')));
    end if;
  end loop;

  create policy "CMS admins can upload to media" on storage.objects
    for insert to authenticated
    with check (bucket_id = 'media' and (select public.is_admin()));

  create policy "CMS admins can update media" on storage.objects
    for update to authenticated
    using (bucket_id = 'media' and (select public.is_admin()))
    with check (bucket_id = 'media' and (select public.is_admin()));

  create policy "CMS admins can delete media" on storage.objects
    for delete to authenticated
    using (bucket_id = 'media' and (select public.is_admin()));
exception
  -- storage.objects belongs to Supabase's storage service. If this project
  -- will not let the SQL editor change its rules, everything above still
  -- applies; the report says so and the rules go in by hand instead.
  when insufficient_privilege then
    insert into pg_temp.sigc_changes (section, target, change) values
      ('PROBLEM', 'storage.objects',
       'media rules NOT CHANGED (' || sqlerrm || '). In Storage > Policies, delete the media rules listed here and add upload, update and delete rules for authenticated with: bucket_id = ''media'' and (select public.is_admin())');
end $$;


-- Let the website's API see is_admin() straight away.
notify pgrst, 'reload schema';


-- 6. Report ------------------------------------------------------------------

with problems as (
  -- Any rule that lets someone change a table in the public schema without
  -- is_admin(), the application form being the one intended exception.
  select format('%s.%s / %s', pol.schemaname, pol.tablename, pol.policyname) as item,
         format('%s for %s when %s', lower(pol.cmd), array_to_string(pol.roles, ', '),
                coalesce(pol.with_check, pol.qual, 'true')) as detail
  from pg_policies pol
  where pol.schemaname = 'public'
    and pol.cmd <> 'SELECT'
    and not (pol.tablename = 'membership_applications' and pol.cmd = 'INSERT')
    and concat(pol.qual, ' ', pol.with_check) not like '%is_admin()%'
  union all
  -- Anyone other than an admin able to read applications.
  select format('public.membership_applications / %s', pol.policyname),
         format('lets %s read applications when %s', array_to_string(pol.roles, ', '), coalesce(pol.qual, 'true'))
  from pg_policies pol
  where pol.schemaname = 'public' and pol.tablename = 'membership_applications'
    and pol.cmd in ('SELECT', 'ALL')
    and coalesce(pol.qual, '') not like '%is_admin()%'
  union all
  -- Uploads to media that skip is_admin().
  select format('storage.objects / %s', pol.policyname),
         format('%s for %s when %s', lower(pol.cmd), array_to_string(pol.roles, ', '),
                coalesce(pol.with_check, pol.qual, 'true'))
  from pg_policies pol
  where pol.schemaname = 'storage' and pol.tablename = 'objects'
    and pol.cmd <> 'SELECT'
    and (concat(pol.qual, ' ', pol.with_check) like '%''media''%'
         or concat(pol.qual, ' ', pol.with_check) not like '%bucket_id%')
    and concat(pol.qual, ' ', pol.with_check) not like '%is_admin()%'
  union all
  select 'storage.objects', 'no admin-only upload rule for the media bucket'
  where not exists (
    select 1 from pg_policies pol
    where pol.schemaname = 'storage' and pol.tablename = 'objects'
      and pol.policyname = 'CMS admins can upload to media'
  )
  union all
  -- Tables nobody has turned row level security on for.
  select format('public.%s', c.relname),
         'row level security is OFF: anyone with the public key can read and change it'
  from pg_class c
  where c.relnamespace = 'public'::regnamespace
    and c.relkind in ('r', 'p')
    and not c.relrowsecurity
)
select section, item, detail
from (
  select 1 as ord, 'PROBLEM' as section, pr.item, pr.detail
  from problems pr
  union all
  select 1, 'OK', 'access rules', 'every way to change CMS content, read applications or upload to media now needs an admin'
  where not exists (select 1 from problems)
    and not exists (select 1 from pg_temp.sigc_changes ch where ch.section = 'PROBLEM')
  union all
  select 2, 'CMS admin', u.email, 'can use the CMS'
  from public.admin_users a
  join auth.users u on u.id = a.user_id
  union all
  select 3, 'NOT FOUND', l.email, 'no account has this address, so it was not added'
  from (select distinct lower(trim(e.email)) as email from pg_temp.sigc_admin_emails e) l
  where not exists (select 1 from auth.users u where lower(u.email) = l.email)
  union all
  select 4, 'No CMS access', coalesce(u.email, u.phone, u.id::text),
         format('account created %s, %s', to_char(u.created_at, 'DD Mon YYYY'),
                coalesce('last signed in ' || to_char(u.last_sign_in_at, 'DD Mon YYYY'), 'never signed in'))
  from auth.users u
  where not exists (select 1 from public.admin_users a where a.user_id = u.id)
  union all
  select case ch.section when 'PROBLEM' then 1 when 'Skipped' then 5 else 6 end,
         ch.section, ch.target || coalesce(' / ' || ch.rule, ''), ch.change
  from pg_temp.sigc_changes ch
) report
order by ord, section, item;
