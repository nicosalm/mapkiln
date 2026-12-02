-- Sharing a world (PLAN D15, D22, D41): who is in it and in what role, a link for each role that
-- lets whoever signs in with it join, and a public link that anyone may open to view. Every
-- change is the owner's, through functions; a member may also leave.

-- An invite link per world and role. The token is kept, not a hash of it, so the owner can copy
-- the link again; only the owner reads it, through invite_links(). Making a new one ends the old.
create table public.world_invites (
  world_id uuid not null references public.worlds on delete cascade,
  role public.world_role not null check (role <> 'owner'),
  token text not null unique,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  primary key (world_id, role)
);
create index world_invites_created_by_idx on public.world_invites (created_by);
alter table public.world_invites enable row level security;
revoke all on table public.world_invites from anon, authenticated;

-- The public link's token, kept for the same reason. It replaces the hash the first migration
-- planned, which nothing wrote.
alter table public.worlds add column public_token text unique;
alter table public.worlds drop column public_token_hash;

-- A token long and random enough that it cannot be guessed, written for a URL.
create function private.new_token()
returns text
language sql volatile set search_path = ''
as $$
  select translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/', '-_');
$$;

create function private.require_owner(p_world_id uuid)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.world_role_of(p_world_id) is distinct from 'owner' then
    raise exception 'only the owner can change who shares this world' using errcode = 'insufficient_privilege';
  end if;
end;
$$;

-- Who is in a world, for its members: the share dialog's list and the people in the editor.
create function public.world_people(p_world_id uuid)
returns table (
  user_id uuid,
  role public.world_role,
  display_name text,
  avatar_url text,
  avatar_hidden boolean
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.world_role_of(p_world_id) is null then
    raise exception 'not a member of this world' using errcode = 'insufficient_privilege';
  end if;
  return query
    select m.user_id, m.role, p.display_name::text, p.avatar_url, p.avatar_hidden
    from public.world_members m
    join public.profiles p on p.id = m.user_id
    where m.world_id = p_world_id
    order by m.role, m.created_at;
end;
$$;

create function public.set_member_role(p_world_id uuid, p_user_id uuid, p_role public.world_role)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_owner(p_world_id);
  if p_role = 'owner' then
    raise exception 'ownership is not given here' using errcode = 'insufficient_privilege';
  end if;
  update public.world_members set role = p_role
  where world_id = p_world_id and user_id = p_user_id and role <> 'owner';
end;
$$;

-- The owner removes anyone else; anyone else may remove only themselves (leave).
create function public.remove_member(p_world_id uuid, p_user_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  if p_user_id is distinct from caller then
    perform private.require_owner(p_world_id);
  end if;
  delete from public.world_members
  where world_id = p_world_id and user_id = p_user_id and role <> 'owner';
end;
$$;

-- The invite links of a world, made on first asking.
create function public.invite_links(p_world_id uuid)
returns table (role public.world_role, token text)
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_owner(p_world_id);
  insert into public.world_invites (world_id, role, token, created_by)
  select p_world_id, r.role, private.new_token(), (select auth.uid())
  from (values ('editor'::public.world_role), ('viewer'::public.world_role)) as r(role)
  on conflict on constraint world_invites_pkey do nothing;
  return query
    select i.role, i.token from public.world_invites i where i.world_id = p_world_id order by i.role;
end;
$$;

-- A new link for a role; the old one stops working.
create function public.renew_invite_link(p_world_id uuid, p_role public.world_role)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  fresh text := private.new_token();
begin
  perform private.require_owner(p_world_id);
  if p_role = 'owner' then
    raise exception 'there is no link to own a world' using errcode = 'insufficient_privilege';
  end if;
  insert into public.world_invites (world_id, role, token, created_by)
  values (p_world_id, p_role, fresh, (select auth.uid()))
  on conflict (world_id, role) do update set token = excluded.token, created_by = excluded.created_by, created_at = now();
  return fresh;
end;
$$;

-- Joining by an invite link. Someone already in the world keeps their role; a world in the
-- trash takes no one.
create function public.accept_invite(p_token text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  invite record;
begin
  if caller is null then
    raise exception 'sign in to join a world' using errcode = 'insufficient_privilege';
  end if;
  select i.world_id, i.role, i.created_by into invite
  from public.world_invites i
  join public.worlds w on w.id = i.world_id
  where i.token = p_token and w.deleted_at is null;
  if not found then
    raise exception 'this invite link no longer works' using errcode = 'no_data_found';
  end if;
  insert into public.world_members (world_id, user_id, role, invited_by)
  values (invite.world_id, caller, invite.role, invite.created_by)
  on conflict (world_id, user_id) do nothing;
  return invite.world_id;
end;
$$;

-- Who may see the world beyond its members (D41): nobody, or anyone with its public link. The
-- gallery (listed) arrives in M6b. The link's token is made the first time it is needed.
create function public.set_visibility(p_world_id uuid, p_visibility text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  token text;
begin
  perform private.require_owner(p_world_id);
  if p_visibility not in ('private', 'link') then
    raise exception 'a world is private or open to its link' using errcode = 'check_violation';
  end if;
  update public.worlds
  set visibility = p_visibility,
      public_token = case when p_visibility = 'link' then coalesce(public_token, private.new_token()) else public_token end
  where id = p_world_id
  returning public_token into token;
  return case when p_visibility = 'link' then token end;
end;
$$;

-- A new public link; the old one stops working.
create function public.renew_public_link(p_world_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  token text;
begin
  perform private.require_owner(p_world_id);
  update public.worlds set public_token = private.new_token() where id = p_world_id returning public_token into token;
  return token;
end;
$$;

-- The owner's view of how the world is shared: its visibility and public link.
create function public.world_sharing(p_world_id uuid)
returns table (visibility text, public_token text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_owner(p_world_id);
  return query select w.visibility, w.public_token from public.worlds w where w.id = p_world_id;
end;
$$;

-- What anyone holding a public link may know: which world it opens, and its name. Nothing
-- answers for a world that is private, in the trash or taken down.
create function public.public_world(p_token text)
returns table (id uuid, name text)
language sql stable security definer set search_path = ''
as $$
  select w.id, w.name::text
  from public.worlds w
  where w.public_token = p_token and w.visibility <> 'private' and w.deleted_at is null;
$$;

revoke execute on function
  private.new_token(), private.require_owner(uuid)
  from public;
revoke execute on function
  public.world_people(uuid), public.set_member_role(uuid, uuid, public.world_role),
  public.remove_member(uuid, uuid), public.invite_links(uuid),
  public.renew_invite_link(uuid, public.world_role), public.accept_invite(text),
  public.set_visibility(uuid, text), public.renew_public_link(uuid), public.world_sharing(uuid),
  public.public_world(text)
  from public, anon;
grant execute on function
  public.world_people(uuid), public.set_member_role(uuid, uuid, public.world_role),
  public.remove_member(uuid, uuid), public.invite_links(uuid),
  public.renew_invite_link(uuid, public.world_role), public.accept_invite(text),
  public.set_visibility(uuid, text), public.renew_public_link(uuid), public.world_sharing(uuid),
  public.public_world(text)
  to authenticated;
grant execute on function public.public_world(text) to anon;
