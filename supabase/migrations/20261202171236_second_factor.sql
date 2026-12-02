-- Two-factor (PLAN D53): an account that has turned it on reaches no world until its session has
-- given the second factor (Supabase's `aal2`). Every way into a world (the access rules, the
-- functions, the room reading a role with the person's token) asks the two functions below, so
-- the rule stands everywhere at once.

create function private.second_factor_satisfied()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2'
    or not exists (
      select 1 from auth.mfa_factors f
      where f.user_id = (select auth.uid()) and f.status = 'verified'
    );
$$;
revoke execute on function private.second_factor_satisfied() from public;
grant execute on function private.second_factor_satisfied() to authenticated;

create or replace function private.world_role_of(p_world_id uuid)
returns public.world_role
language sql stable security definer set search_path = ''
as $$
  select m.role
  from public.world_members m
  join public.worlds w on w.id = m.world_id
  where m.world_id = p_world_id
    and m.user_id = (select auth.uid())
    and (w.deleted_at is null or m.role = 'owner')
    and private.second_factor_satisfied();
$$;

create or replace function private.my_world_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select m.world_id
  from public.world_members m
  join public.worlds w on w.id = m.world_id
  where m.user_id = (select auth.uid())
    and (w.deleted_at is null or m.role = 'owner')
    and private.second_factor_satisfied();
$$;

create or replace function public.my_worlds()
returns table (
  id uuid,
  name text,
  description text,
  role public.world_role,
  owner_id uuid,
  owner_name text,
  doc_bytes integer,
  created_at timestamptz,
  updated_at timestamptz,
  deleted_at timestamptz,
  visibility text,
  member_count integer
)
language sql stable security definer set search_path = ''
as $$
  select w.id, w.name::text, w.description::text, m.role, w.owner_id, p.display_name::text,
         w.doc_bytes, w.created_at, w.updated_at, w.deleted_at, w.visibility,
         (select count(*)::integer from public.world_members everyone where everyone.world_id = w.id)
  from public.world_members m
  join public.worlds w on w.id = m.world_id
  join public.profiles p on p.id = w.owner_id
  where m.user_id = (select auth.uid())
    and (w.deleted_at is null or m.role = 'owner')
    and private.second_factor_satisfied()
  order by w.updated_at desc;
$$;

-- Making or claiming a world, and joining one, wait for the second factor too.
create or replace function public.create_world(p_id uuid, p_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  existing_owner uuid;
begin
  if caller is null or not private.second_factor_satisfied() then
    raise exception 'sign in to make a cloud world' using errcode = 'insufficient_privilege';
  end if;

  insert into public.worlds (id, owner_id, name)
  values (p_id, caller, btrim(p_name))
  on conflict (id) do nothing;

  if not found then
    select owner_id into existing_owner from public.worlds where id = p_id;
    if existing_owner is distinct from caller then
      raise exception 'a world with this id already exists' using errcode = '23505';
    end if;
    return;
  end if;

  insert into public.world_members (world_id, user_id, role)
  values (p_id, caller, 'owner');
end;
$$;

create or replace function public.accept_invite(p_token text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  caller_email text := lower((select auth.jwt() ->> 'email'));
  invite record;
begin
  if caller is null or not private.second_factor_satisfied() then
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
