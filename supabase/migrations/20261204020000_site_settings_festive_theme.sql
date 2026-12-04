-- Site-wide settings, starting with the festive decorations.
--
-- public.site_settings holds small, non-private settings for the whole
-- marketplace, one row per key. Everyone can read them (the website reads
-- them on every page); only verified admins can change them
-- (public.buysell_is_verified_admin(), as for other admin-only writes).
--
-- Key 'festive_theme' is set from the admin Branding tab:
--   { "theme": "christmas", "message": "optional custom banner text",
--     "effects": true }
-- theme is one of off, christmas, newyear, valentine, easter, eid,
-- independence, blackfriday (src/lib/festiveThemes.js). It starts "off".

create table if not exists public.site_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

alter table public.site_settings enable row level security;

alter table public.site_settings drop constraint if exists site_settings_festive_theme_check;
alter table public.site_settings add constraint site_settings_festive_theme_check check (
  key <> 'festive_theme'
  or (
    coalesce(value->>'theme', '') in ('off', 'christmas', 'newyear', 'valentine', 'easter', 'eid', 'independence', 'blackfriday')
    and coalesce(char_length(value->>'message'), 0) <= 160
    and (value->'effects' is null or jsonb_typeof(value->'effects') = 'boolean')
  )
);

create or replace function public.site_settings_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists site_settings_touch on public.site_settings;
create trigger site_settings_touch
  before insert or update on public.site_settings
  for each row execute function public.site_settings_touch();

revoke all on public.site_settings from anon, authenticated;
grant select on public.site_settings to anon, authenticated;
grant insert, update on public.site_settings to authenticated;

drop policy if exists "Anyone can read site settings" on public.site_settings;
create policy "Anyone can read site settings"
  on public.site_settings for select
  to anon, authenticated
  using (true);

drop policy if exists "Verified admins add site settings" on public.site_settings;
create policy "Verified admins add site settings"
  on public.site_settings for insert
  to authenticated
  with check (public.buysell_is_verified_admin());

drop policy if exists "Verified admins change site settings" on public.site_settings;
create policy "Verified admins change site settings"
  on public.site_settings for update
  to authenticated
  using (public.buysell_is_verified_admin())
  with check (public.buysell_is_verified_admin());

insert into public.site_settings (key, value)
values ('festive_theme', '{"theme": "off", "effects": true}'::jsonb)
on conflict (key) do nothing;
