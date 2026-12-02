-- Invites by email (PLAN D15, D93): an invite link bound to one address, so only someone signed in
-- with that verified email takes it. The owner sees them pending and may cancel one; taken, it
-- is gone. The address is the owner's to know, as they typed it; it shows to no one else.

create table public.world_email_invites (
  world_id uuid not null references public.worlds on delete cascade,
  email text not null check (email = lower(email) and email like '%_@_%'),
  role public.world_role not null check (role <> 'owner'),
  token text not null unique,
  invited_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  primary key (world_id, email)
);
create index world_email_invites_invited_by_idx on public.world_email_invites (invited_by);
alter table public.world_email_invites enable row level security;
revoke all on table public.world_email_invites from anon, authenticated;

-- Pending email invites a world may hold at once, so nobody uses one to send mail in bulk.
create function private.email_invites_per_world() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 50 $$;

-- Invites someone by email, or invites them again: a new token, the old link stops. Returns what
-- the email needs: the token, the world's name and the inviter's.
create function public.invite_by_email(p_world_id uuid, p_email text, p_role public.world_role)
returns table (token text, world_name text, inviter_name text)
language plpgsql security definer set search_path = ''
as $$
declare
  address text := lower(btrim(p_email));
  fresh text := private.new_token();
begin
  perform private.require_owner(p_world_id);
  if p_role = 'owner' then
    raise exception 'ownership is not given by invite' using errcode = 'insufficient_privilege';
  end if;
  if (select count(*) from public.world_email_invites i where i.world_id = p_world_id and i.email <> address)
       >= private.email_invites_per_world() then
    raise exception 'this world has as many invites waiting as it may' using errcode = 'program_limit_exceeded';
  end if;
  insert into public.world_email_invites (world_id, email, role, token, invited_by)
  values (p_world_id, address, p_role, fresh, (select auth.uid()))
  on conflict on constraint world_email_invites_pkey
  do update set role = excluded.role, token = excluded.token, invited_by = excluded.invited_by, created_at = now();
  return query
    select fresh, w.name::text, p.display_name::text
    from public.worlds w, public.profiles p
    where w.id = p_world_id and p.id = (select auth.uid());
end;
$$;

create function public.email_invites(p_world_id uuid)
returns table (email text, role public.world_role, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_owner(p_world_id);
  return query
    select i.email, i.role, i.created_at from public.world_email_invites i
    where i.world_id = p_world_id order by i.created_at;
end;
$$;

create function public.cancel_email_invite(p_world_id uuid, p_email text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_owner(p_world_id);
  delete from public.world_email_invites where world_id = p_world_id and email = lower(btrim(p_email));
end;
$$;

-- Joining by a link: a world's link for a role, or an invite sent to the email one signed in with.
create or replace function public.accept_invite(p_token text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  caller_email text := lower((select auth.jwt() ->> 'email'));
  invite record;
begin
  if caller is null then
    raise exception 'sign in to join a world' using errcode = 'insufficient_privilege';
  end if;
  select i.world_id, i.role, i.created_by as inviter, null::text as email into invite
  from public.world_invites i
  join public.worlds w on w.id = i.world_id
  where i.token = p_token and w.deleted_at is null;
  if not found then
    select e.world_id, e.role, e.invited_by as inviter, e.email into invite
    from public.world_email_invites e
    join public.worlds w on w.id = e.world_id
    where e.token = p_token and w.deleted_at is null;
    if not found then
      raise exception 'this invite link no longer works' using errcode = 'no_data_found';
    end if;
    if invite.email is distinct from caller_email then
      raise exception 'this invite is for another email address' using errcode = 'invalid_authorization_specification';
    end if;
    delete from public.world_email_invites where token = p_token;
  end if;
  insert into public.world_members (world_id, user_id, role, invited_by)
  values (invite.world_id, caller, invite.role, invite.inviter)
  on conflict (world_id, user_id) do nothing;
  return invite.world_id;
end;
$$;

revoke execute on function private.email_invites_per_world() from public;
revoke execute on function
  public.invite_by_email(uuid, text, public.world_role), public.email_invites(uuid),
  public.cancel_email_invite(uuid, text)
  from public, anon;
grant execute on function
  public.invite_by_email(uuid, text, public.world_role), public.email_invites(uuid),
  public.cancel_email_invite(uuid, text)
  to authenticated;
