# Admin allowlist: test plan

What has to be true once `migrations/20261118121500_admin_allowlist.sql` is run and the website change (`src/proxy.ts`, `src/app/login/page.tsx`) is deployed:

- A signed-in account that is not on the admin list cannot read membership applications, cannot save any website content and cannot upload photos, and is kept out of `/admin`.
- An admin can do all of that as before.
- Visitors still see the website and can still send in a membership application.

## Order of work

1. **Turn off sign-ups.** Supabase dashboard > Authentication > Sign In / Providers > "Allow new users to sign up": off. Inviting people from the dashboard and password resets keep working.
2. **Run the migration.** Put the admin email addresses in its EDIT HERE list, paste the whole file into the SQL editor and run it. The SQL editor will warn about destructive operations, because the file replaces access rules; confirm. The first row of the result must be `OK`. Read the `No CMS access` rows: any account you do not recognise was created while sign-ups were open, so delete it under Authentication > Users.
3. **Deploy the website change.** Do this after step 2: the website asks the database's `is_admin()` before opening `/admin`, and turns everyone away while that function does not exist yet.

## 1. Database check (two minutes, changes nothing)

Paste this into the SQL editor and run it as the default `postgres` role. It acts as a visitor, as a made-up signed-in account that is not on the list, and as the first admin on the list, and tries each thing for real. Every change it makes is rolled back, so it is safe on the live site. If the editor warns about destructive operations, confirm.

**Every row must say PASS.** When one says FAIL, the `got` column shows what happened instead.

```sql
-- CMS access check. Paste into the Supabase SQL editor and run it as the
-- default postgres role. Every change it attempts is rolled back, so it is
-- safe to run on the live site, as often as you like.
create or replace function pg_temp.sigc_check(
  account text,                -- 'visitor', 'non-admin' or 'admin'
  description text,
  expect text,                 -- 'allowed' or 'refused'
  attempt text,                -- run as that account; a select must return a count
  setup text default null      -- run first, with full rights
)
returns table (who text, what text, expected text, got text, result text)
language plpgsql
as $fn$
declare
  uid uuid;
  n bigint;
  outcome text;
begin
  if account = 'admin' then
    select a.user_id into uid from public.admin_users a order by a.created_at limit 1;
  else
    uid := gen_random_uuid();  -- a made-up signed-in account that is not on the list
  end if;

  begin
    if setup is not null then
      execute setup;
    end if;

    if account = 'visitor' then
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      perform set_config('role', 'anon', true);
    else
      perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
    end if;

    if attempt ilike 'select%' then
      execute attempt into n;
    else
      execute attempt;
      get diagnostics n = row_count;
    end if;
    outcome := n || ' row(s)';
    raise sqlstate 'SIGC0';  -- undo everything this check did
  exception
    when sqlstate 'SIGC0' then null;
    when insufficient_privilege then outcome := 'refused: ' || sqlerrm;
    when others then outcome := 'error: ' || sqlerrm;
  end;

  who := account;
  what := description;
  expected := expect;
  got := outcome;
  result := case
    when expect = 'allowed' and outcome ~ '^[1-9][0-9]* row' then 'PASS'
    when expect = 'refused' and (outcome = '0 row(s)' or outcome like 'refused:%') then 'PASS'
    else 'FAIL'
  end;
  return next;
end
$fn$;

-- Test rows, all rolled back: one application and one course rule.
with
  application(sql) as (values ($q$insert into public.membership_applications
      (first_name, last_name, email, phone, address, suburb, postcode, membership_type,
       emergency_name, emergency_phone, handicap, previous_club, golflink_no)
      values ('Access', 'Check', 'access-check@example.invalid', '', '', '', '', 'social', '', '', '', '', '')$q$)),
  rule(sql) as (values ($q$insert into public.course_rules (id, body, sort_order)
      values ('6f1e0c3a-55b2-4d6e-9a0f-0c5e1d2b7a41', 'Access check', 9999)$q$)),
  checks(ord, account, description, expect, attempt, setup) as (values
    (1,  'visitor',   'reads the website content',               'allowed', 'select count(*) from public.site_settings', null),
    (2,  'visitor',   'sends in a membership application',       'allowed', (select sql from application), null),
    (3,  'visitor',   'reads membership applications',           'refused', $q$select count(*) from public.membership_applications where email = 'access-check@example.invalid'$q$, (select sql from application)),
    (4,  'visitor',   'changes the site details',                'refused', 'update public.site_settings set value = value', null),
    (5,  'visitor',   'adds a course rule',                      'refused', (select sql from rule), null),
    (6,  'visitor',   'uploads to the media bucket',             'refused', $q$insert into storage.objects (bucket_id, name) values ('media', 'uploads/access-check-' || gen_random_uuid() || '.txt')$q$, null),
    (7,  'non-admin', 'reads the website content',               'allowed', 'select count(*) from public.site_settings', null),
    (8,  'non-admin', 'sends in a membership application',       'allowed', (select sql from application), null),
    (9,  'non-admin', 'reads membership applications',           'refused', $q$select count(*) from public.membership_applications where email = 'access-check@example.invalid'$q$, (select sql from application)),
    (10, 'non-admin', 'changes an application''s status',        'refused', $q$update public.membership_applications set status = 'contacted' where email = 'access-check@example.invalid'$q$, (select sql from application)),
    (11, 'non-admin', 'deletes an application',                  'refused', $q$delete from public.membership_applications where email = 'access-check@example.invalid'$q$, (select sql from application)),
    (12, 'non-admin', 'changes the site details',                'refused', 'update public.site_settings set value = value', null),
    (13, 'non-admin', 'adds a course rule',                      'refused', (select sql from rule), null),
    (14, 'non-admin', 'deletes a course rule',                   'refused', $q$delete from public.course_rules where id = '6f1e0c3a-55b2-4d6e-9a0f-0c5e1d2b7a41'$q$, (select sql from rule)),
    (15, 'non-admin', 'uploads to the media bucket',             'refused', $q$insert into storage.objects (bucket_id, name) values ('media', 'uploads/access-check-' || gen_random_uuid() || '.txt')$q$, null),
    (16, 'admin',     'reads membership applications',           'allowed', $q$select count(*) from public.membership_applications where email = 'access-check@example.invalid'$q$, (select sql from application)),
    (17, 'admin',     'changes an application''s status',        'allowed', $q$update public.membership_applications set status = 'contacted' where email = 'access-check@example.invalid'$q$, (select sql from application)),
    (18, 'admin',     'deletes an application',                  'allowed', $q$delete from public.membership_applications where email = 'access-check@example.invalid'$q$, (select sql from application)),
    (19, 'admin',     'changes the site details',                'allowed', 'update public.site_settings set value = value', null),
    (20, 'admin',     'adds a course rule',                      'allowed', (select sql from rule), null),
    (21, 'admin',     'deletes a course rule',                   'allowed', $q$delete from public.course_rules where id = '6f1e0c3a-55b2-4d6e-9a0f-0c5e1d2b7a41'$q$, (select sql from rule)),
    (22, 'admin',     'uploads to the media bucket',             'allowed', $q$insert into storage.objects (bucket_id, name) values ('media', 'uploads/access-check-' || gen_random_uuid() || '.txt')$q$, null)
  )
select r.result, r.who, r.what, r.expected, r.got
from checks c
cross join lateral pg_temp.sigc_check(c.account, c.description, c.expect, c.attempt, c.setup) r
order by c.ord;
```

If only "admin / uploads to the media bucket" fails, and the message mentions a storage table other than `objects`, the check has hit a quirk of Supabase's storage internals rather than a rule. Step 8 below tests the same thing for real.

## 2. In the browser, on the live site

You need one throwaway account that is not an admin. With sign-ups off, make it in Supabase: Authentication > Users > Add user > Create new user, with an address you control and "Auto Confirm User" ticked.

**Someone who is not an admin**

1. Sign in at `/login` with the throwaway account. You stay on the sign-in page, which says the account does not have access to the CMS.
2. Go to `/admin` in the address bar. You land back on the sign-in page.
3. Access is checked on every visit, not just at sign-in. In the SQL editor, add the throwaway account to the list:
   `insert into public.admin_users (user_id) select id from auth.users where lower(email) = 'throwaway@example.com';`
   Sign in with it: you reach the CMS. Take it off the list again:
   `delete from public.admin_users where user_id = (select id from auth.users where lower(email) = 'throwaway@example.com');`
   Click any page in the CMS. You are sent to the sign-in page with the access message.
4. Delete the throwaway account under Authentication > Users.

**An admin**

5. Sign in with an admin account. The dashboard opens and shows the New applications count.
6. Member applications lists the applications.
7. Change something small, such as a phone number under Site details, and save. You see "Saved". Put it back.
8. Open the Gallery or Homepage screen and upload a photo in an image field. You see "Image uploaded". Leave without saving.

**Visitors**

9. In a private window, signed out: the home page, News and the Course guide show the club's own content.
10. Send in a membership application with test details. You see "Application received". Then delete it in Member applications as an admin.

## Adding or removing an admin later

- **Add:** invite them from Authentication > Users > Invite user. Then add their address to the EDIT HERE list and run the migration again, or run:
  `insert into public.admin_users (user_id) select id from auth.users where lower(email) = 'new.admin@example.com';`
- **Remove:**
  `delete from public.admin_users where user_id = (select id from auth.users where lower(email) = 'them@example.com');`
- Either takes effect on their next page load.
- Any new CMS table needs the same rules. After running a migration that adds one (such as `20261118000000_club_directors.sql`), run the allowlist migration again. Its report flags any table that is still open.
