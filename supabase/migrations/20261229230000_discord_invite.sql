-- Where the site's /discord leads, set in the admin area: a new invite no longer waits for a
-- deploy. Only Discord's own invites are taken, so the site's address can never lead anywhere else.
create table public.site_settings (
  id boolean primary key default true check (id),
  discord_invite text check (discord_invite ~ '^https://(discord\.gg|discord\.com/invite)/[A-Za-z0-9-]+$'),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
alter table public.site_settings enable row level security;
revoke all on table public.site_settings from anon, authenticated;
insert into public.site_settings default values;

-- The invite, for anyone; none until one is set, and the app then uses its own.
create function public.discord_invite()
returns text
language sql stable security definer set search_path = ''
as $$ select s.discord_invite from public.site_settings s $$;
revoke execute on function public.discord_invite() from public;
grant execute on function public.discord_invite() to anon, authenticated, service_role;

create function public.admin_set_discord_invite(p_admin uuid, p_invite text)
returns void
language sql security definer set search_path = ''
as $$
  update public.site_settings
  set discord_invite = p_invite, updated_by = p_admin, updated_at = now()
  where id;
$$;
revoke execute on function public.admin_set_discord_invite(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_set_discord_invite(uuid, text) to service_role;
