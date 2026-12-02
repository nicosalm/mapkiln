-- From the review of M5 (PROGRESS): what a first factor alone could still reach, a day's limit on
-- the invites an account sends by email, and a helper of Supabase's own that anyone could call.

-- Two-factor (PLAN D53): until a session has given the account's second factor it reads and
-- changes nothing of its profile, chooses no avatar and leaves no world. Worlds asked this
-- already, through `world_role_of` and `my_world_ids`; these three did not.
create policy "second factor first" on public.profiles
  as restrictive for all to authenticated
  using ((select private.second_factor_satisfied()))
  with check ((select private.second_factor_satisfied()));

create or replace function public.choose_avatar(p_source text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  photo text;
begin
  if caller is null or not private.second_factor_satisfied() then
    raise exception 'sign in to choose a photo' using errcode = 'insufficient_privilege';
  end if;
  if p_source = 'initials' then
    update public.profiles set avatar_source = 'initials', avatar_hidden = true where id = caller;
    return;
  end if;
  select private.photo_of(i.identity_data) into photo
  from auth.identities i
  where i.user_id = caller and i.provider = p_source
  order by i.updated_at desc nulls last
  limit 1;
  if photo is null then
    raise exception 'that way of signing in gives no photo' using errcode = 'no_data_found';
  end if;
  update public.profiles
  set avatar_url = photo, avatar_source = p_source, avatar_hidden = false
  where id = caller;
end;
$$;

-- The owner removes anyone else; anyone else may remove only themselves (leave).
create or replace function public.remove_member(p_world_id uuid, p_user_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  if p_user_id is distinct from caller then
    perform private.require_owner(p_world_id);
  elsif not private.second_factor_satisfied() then
    raise exception 'sign in to leave a world' using errcode = 'insufficient_privilege';
  end if;
  delete from public.world_members
  where world_id = p_world_id and user_id = p_user_id and role <> 'owner';
end;
$$;

-- Invites an account may send by email in a day (UTC), whatever worlds they are for, so no one
-- sends mail in bulk through MapKiln. A row for each account that has sent any: the day it last
-- sent on and how many that day. Cancelling an invite or sending it again gives none back.
create function private.email_invites_per_day() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 50 $$;
revoke execute on function private.email_invites_per_day() from public;

create table public.email_invite_sends (
  user_id uuid primary key references public.profiles on delete cascade,
  sent_on date not null,
  count integer not null
);
alter table public.email_invite_sends enable row level security;
revoke all on table public.email_invite_sends from anon, authenticated;

create or replace function public.invite_by_email(p_world_id uuid, p_email text, p_role public.world_role)
returns table (token text, world_name text, inviter_name text)
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  address text := lower(btrim(p_email));
  fresh text := private.new_token();
  today date := (now() at time zone 'utc')::date;
  sent integer;
begin
  perform private.require_owner(p_world_id);
  if p_role = 'owner' then
    raise exception 'ownership is not given by invite' using errcode = 'insufficient_privilege';
  end if;
  if (select count(*) from public.world_email_invites i where i.world_id = p_world_id and i.email <> address)
       >= private.email_invites_per_world() then
    raise exception 'this world has as many invites waiting as it may' using errcode = 'program_limit_exceeded';
  end if;
  insert into public.email_invite_sends as s (user_id, sent_on, count)
  values (caller, today, 1)
  on conflict (user_id) do update
  set count = case when s.sent_on = excluded.sent_on then s.count + 1 else 1 end,
      sent_on = excluded.sent_on
  returning s.count into sent;
  if sent > private.email_invites_per_day() then
    raise exception 'this account has sent as many invites as it may in a day' using errcode = 'configuration_limit_exceeded';
  end if;
  insert into public.world_email_invites (world_id, email, role, token, invited_by)
  values (p_world_id, address, p_role, fresh, caller)
  on conflict on constraint world_email_invites_pkey
  do update set role = excluded.role, token = excluded.token, invited_by = excluded.invited_by, created_at = now();
  return query
    select fresh, w.name::text, p.display_name::text
    from public.worlds w, public.profiles p
    where w.id = p_world_id and p.id = caller;
end;
$$;

-- Supabase's dashboard makes `public.rls_auto_enable()` on a hosted project, an event trigger's
-- function that turns the access rules on for every new table. It is no one's to call; the local
-- stack has none.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;
