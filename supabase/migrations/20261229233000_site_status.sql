-- What an admin sets for the whole site at once (the admin area's Settings): a notice over every
-- page, and new accounts paused. And who signed up over some days, behind the columns of Stats.
create function private.notice_max_length() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 160 $$;

alter table public.site_settings
  add column notice text check (char_length(notice) between 1 and private.notice_max_length()),
  add column signups_paused boolean not null default false;

create function public.site_status()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('notice', s.notice, 'signupsPaused', s.signups_paused) from public.site_settings s
$$;
revoke execute on function public.site_status() from public;
grant execute on function public.site_status() to anon, authenticated, service_role;

create function public.admin_set_notice(p_admin uuid, p_notice text)
returns void
language sql security definer set search_path = ''
as $$
  update public.site_settings set notice = p_notice, updated_by = p_admin, updated_at = now() where id;
$$;
revoke execute on function public.admin_set_notice(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_set_notice(uuid, text) to service_role;

create function public.admin_pause_signups(p_admin uuid, p_paused boolean)
returns void
language sql security definer set search_path = ''
as $$
  update public.site_settings set signups_paused = p_paused, updated_by = p_admin, updated_at = now() where id;
$$;
revoke execute on function public.admin_pause_signups(uuid, boolean) from public, anon, authenticated;
grant execute on function public.admin_pause_signups(uuid, boolean) to service_role;

-- Held here and not on the sign-in page, so no way of signing up goes round it. Signing in makes
-- no account, and is not touched.
create function private.hold_signups()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.site_settings s where s.signups_paused) then
    raise exception 'new accounts are paused' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
revoke execute on function private.hold_signups() from public;
create trigger hold_signups before insert on auth.users
  for each row execute function private.hold_signups();

-- The accounts made from a day on, by the UTC days Stats counts in, the earliest first.
create function public.admin_signups(p_from date, p_days integer, p_limit integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with made as (
    select u.id, u.email::text as email, u.created_at,
           coalesce(u.raw_app_meta_data ->> 'provider', 'email') as method,
           p.display_name::text as display_name, p.username, p.photo_key,
           coalesce(p.last_seen_at >= u.created_at + interval '1 day', false) as returned,
           (select count(*) from public.worlds w where w.owner_id = u.id) as worlds
    from auth.users u
    left join public.profiles p on p.id = u.id
    where u.created_at >= p_from::timestamp at time zone 'UTC'
      and u.created_at < (p_from + p_days)::timestamp at time zone 'UTC'
  )
  select jsonb_build_object(
    'total', (select count(*) from made),
    'returned', (select count(*) from made where returned),
    'withWorlds', (select count(*) from made where worlds > 0),
    'methods', coalesce((
      select jsonb_agg(jsonb_build_object('method', m.method, 'count', m.count) order by m.count desc, m.method)
      from (select method, count(*) from made group by method) m
    ), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id, 'email', f.email, 'displayName', f.display_name, 'username', f.username,
        'photo', f.photo_key, 'createdAt', f.created_at, 'method', f.method, 'worlds', f.worlds
      ) order by f.created_at, f.id)
      from (select * from made order by created_at, id limit private.page_limit(p_limit)) f
    ), '[]'::jsonb)
  );
$$;
revoke execute on function public.admin_signups(date, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_signups(date, integer, integer) to service_role;
