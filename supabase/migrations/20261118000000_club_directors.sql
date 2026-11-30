-- Meet the directors: the club's volunteer board, shown on the About page and
-- edited at /admin/directors.
--
-- Run this once in the Supabase SQL editor for the club's project
-- (omwtfedbyvnbvbrmmbhc). It is safe to run again: nothing here drops data.
--
-- Access matches the other CMS tables: anyone can read, and any signed-in
-- user can add, change or remove rows.
--
-- Like the other list tables (sponsors, gallery_images and so on) it has no
-- created_at column. The admin saves the whole list in one upsert, and a row
-- added in the browser carries no created_at while the loaded rows do, so
-- PostgREST would insert NULL for the new row and a NOT NULL timestamp would
-- reject the entire save.

create table if not exists public.directors (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  role text not null default '',
  photo_url text,
  sort_order integer not null default 0
);

alter table public.directors enable row level security;

drop policy if exists "Directors are public" on public.directors;
create policy "Directors are public"
  on public.directors for select
  to anon, authenticated
  using (true);

drop policy if exists "Signed-in users can add directors" on public.directors;
create policy "Signed-in users can add directors"
  on public.directors for insert
  to authenticated
  with check (true);

drop policy if exists "Signed-in users can edit directors" on public.directors;
create policy "Signed-in users can edit directors"
  on public.directors for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Signed-in users can remove directors" on public.directors;
create policy "Signed-in users can remove directors"
  on public.directors for delete
  to authenticated
  using (true);

grant select on public.directors to anon, authenticated;
grant insert, update, delete on public.directors to authenticated;

-- Make the new table visible to the website straight away.
notify pgrst, 'reload schema';
