-- Tee colours and "women" in place of "ladies", as the club asked in December
-- 2026. This file:
--
--   1. holes: the men's and women's distances become the blue and red tees
--      (metres_men -> metres_blue, metres_women -> metres_red), and a white
--      tees column is added, 0 for every hole until the club enters it;
--   2. site_settings: the 18-hole totals move to the matching names
--      (course_metres_men -> course_metres_blue, course_metres_women ->
--      course_metres_red). The white total needs no row until it is saved;
--   3. news: the "ladies" section becomes "women", stored value included, so
--      the word no longer shows anywhere, the page address included.
--
-- How to run it
--   * Paste the whole file into the SQL editor for project omwtfedbyvnbvbrmmbhc
--     and run it. The editor warns about destructive operations because
--     columns are renamed and an old check rule is replaced; confirm.
--   * Then deploy the website change straight away. Until it is live, the old
--     site looks for the old names: a course page rebuilt in those minutes can
--     show blank distances and an out-of-date 18-hole total, and saving holes
--     in the old admin fails. The new deployment fixes all of it, and nothing
--     is lost either way.
--   * The result table is a short report: the holes' tee columns, the 18-hole
--     totals and the news sections in use.
--
-- Safe to run again: every step checks what is already there first. It runs
-- as one transaction, so if any step fails nothing changes.

begin;

-- 1. Holes ------------------------------------------------------------------

do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'holes' and column_name = 'metres_men')
     and not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'holes' and column_name = 'metres_blue') then
    alter table public.holes rename column metres_men to metres_blue;
  end if;

  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'holes' and column_name = 'metres_women')
     and not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'holes' and column_name = 'metres_red') then
    alter table public.holes rename column metres_women to metres_red;
  end if;
end $$;

-- A hole added in the admin before a tee is measured saves it as 0.
alter table public.holes add column if not exists metres_white integer not null default 0;
alter table public.holes alter column metres_blue set default 0;
alter table public.holes alter column metres_red set default 0;

-- 2. Settings ---------------------------------------------------------------

-- Each total keeps its value under the new name. If the new name was already
-- saved from the admin, that newer value wins and the old row goes.
update public.site_settings set key = 'course_metres_blue'
where key = 'course_metres_men'
  and not exists (select 1 from public.site_settings where key = 'course_metres_blue');
delete from public.site_settings where key = 'course_metres_men';

update public.site_settings set key = 'course_metres_red'
where key = 'course_metres_women'
  and not exists (select 1 from public.site_settings where key = 'course_metres_red');
delete from public.site_settings where key = 'course_metres_women';

-- 3. News sections ------------------------------------------------------------

-- news.category may be an enum type or text with or without a check rule;
-- each is handled. A check rule is only put back if there was one.
do $$
declare
  col record;
  rule record;
  had_rule boolean := false;
begin
  select c.data_type, format('%I.%I', c.udt_schema, c.udt_name) as udt
  into col
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'news' and c.column_name = 'category';

  if not found then
    raise exception 'public.news has no category column';
  end if;

  if col.data_type = 'USER-DEFINED' then
    if exists (select 1 from pg_enum where enumtypid = col.udt::regtype and enumlabel = 'ladies')
       and not exists (select 1 from pg_enum where enumtypid = col.udt::regtype and enumlabel = 'women') then
      execute format('alter type %s rename value %L to %L', col.udt, 'ladies', 'women');
    end if;
  else
    for rule in
      select conname from pg_constraint
      where conrelid = 'public.news'::regclass
        and contype = 'c'
        and pg_get_constraintdef(oid) ~ '\mcategory\M'
    loop
      execute format('alter table public.news drop constraint %I', rule.conname);
      had_rule := true;
    end loop;

    update public.news set category = 'women' where category = 'ladies';

    if had_rule then
      alter table public.news
        add constraint news_category_check check (category in ('members', 'women', 'vets'));
    end if;
  end if;
end $$;

commit;

-- Make the renamed columns visible to the website straight away.
notify pgrst, 'reload schema';

-- Report ----------------------------------------------------------------------

select 'holes: tee columns' as "check",
       string_agg(column_name, ', ' order by ordinal_position) as result
from information_schema.columns
where table_schema = 'public' and table_name = 'holes' and column_name like 'metres%'
union all
select 'settings: 18-hole totals',
       coalesce(string_agg(key || ' = ' || value, ', ' order by key), 'none saved')
from public.site_settings
where key like 'course_metres%'
union all
select 'news: sections in use',
       coalesce(string_agg(distinct category::text, ', '), 'no posts')
from public.news;
