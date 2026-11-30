-- Course map config: the 3D map's camera, markers, paint, props, fog and the
-- rest, edited with the Config panel on /map and saved here so the club can
-- change the course from the live site.
--
-- Run this once in the Supabase SQL editor for the club's project
-- (omwtfedbyvnbvbrmmbhc), AFTER 20261118121500_admin_allowlist.sql (it uses
-- public.is_admin()). Safe to run again: nothing here drops data.
--
-- One row (id = 1). Until it exists the site uses src/data/map-config.json.
-- Anyone can read it; only admins (public.admin_users) can write it.

create table if not exists public.map_config (
  id integer primary key default 1 check (id = 1),
  config jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

alter table public.map_config enable row level security;

drop policy if exists "Map config is public" on public.map_config;
create policy "Map config is public"
  on public.map_config for select
  to anon, authenticated
  using (true);

drop policy if exists "Admins can add the map config" on public.map_config;
create policy "Admins can add the map config"
  on public.map_config for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "Admins can edit the map config" on public.map_config;
create policy "Admins can edit the map config"
  on public.map_config for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant select on public.map_config to anon, authenticated;
grant insert, update on public.map_config to authenticated;

notify pgrst, 'reload schema';
