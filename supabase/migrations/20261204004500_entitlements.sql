-- Entitlements (PLAN D48, D87, D90, D99, D100; DATA_MODEL §5): what an account may do, asked for
-- by key and never by a plan's name. The free tier's limits and each tier's grants are one row of
-- config, changed without a migration. An account's own rows (a purchase, a grant, a code) name a
-- tier or hold grants of their own, and of every key the most generous value wins, so no row can
-- lower another. Admins' actions go to an append-only log, each written before it runs (D47).

create table public.entitlement_config (
  id boolean primary key default true check (id),
  -- A quota is a whole number, or null for no limit; features are named in a list.
  config jsonb not null check (
    jsonb_typeof(config -> 'free') = 'object'
    and jsonb_typeof(config -> 'tiers') = 'object'
    and jsonb_typeof(config -> 'fairUseWorlds') = 'number'
  ),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
alter table public.entitlement_config enable row level security;
revoke all on table public.entitlement_config from anon, authenticated;

insert into public.entitlement_config (config) values ($config${
  "free": { "maxWorlds": 3, "maxEditors": 2, "historyDays": 7, "exportPngPx": 4096, "features": [] },
  "tiers": {
    "regular": { "maxWorlds": 50, "maxEditors": 10, "historyDays": null, "exportPngPx": 8192, "features": ["exportSvg"] },
    "ultimate": { "maxWorlds": 1000, "maxEditors": null, "historyDays": null, "exportPngPx": 8192, "features": ["exportSvg", "commercialUse"] }
  },
  "fairUseWorlds": 1000
}$config$);

create table public.entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  source text not null check (source in ('grant', 'purchase', 'promo')),
  -- The Stripe Checkout session's id, or the code's: one row each, so a webhook applied twice adds nothing.
  source_ref text,
  product text,
  tier text check (tier in ('regular', 'ultimate')),
  grants jsonb check (grants is null or jsonb_typeof(grants) = 'object'),
  reason text,
  -- An admin's id, from config like the audit log's actor: no reference, so an admin may leave.
  granted_by uuid,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  check (source <> 'grant' or (reason is not null and granted_by is not null)),
  check (tier is not null or grants is not null),
  unique (user_id, source, source_ref)
);

alter table public.entitlements enable row level security;
revoke all on table public.entitlements from anon, authenticated;
grant select on table public.entitlements to authenticated;
create policy "an account reads its own entitlements" on public.entitlements
  for select to authenticated
  using (user_id = (select auth.uid()) and private.second_factor_satisfied());

create table public.admin_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid not null,
  action text not null,
  target_type text not null,
  target_id text not null,
  reason text,
  metadata jsonb,
  created_at timestamptz not null default now()
);
alter table public.admin_audit_log enable row level security;
revoke all on table public.admin_audit_log from anon, authenticated;

create function private.refuse_audit_change()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'the admin audit log only grows' using errcode = 'insufficient_privilege';
end;
$$;
create trigger admin_audit_log_append_only
  before update or delete on public.admin_audit_log
  for each row execute function private.refuse_audit_change();
create trigger admin_audit_log_kept
  before truncate on public.admin_audit_log
  for each statement execute function private.refuse_audit_change();

-- An account's entitlements: the free tier's, then each row it holds now, the row's tier from
-- config and then its own grants. Of each quota the most generous wins (null, no limit, above any
-- number), and features combine.
create function private.effective_entitlements(p_user uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with settings as (
    select c.config from public.entitlement_config c
  ),
  held as (
    select e.tier, e.grants from public.entitlements e
    where e.user_id = p_user and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())
  ),
  sources as (
    select settings.config -> 'free' as grants from settings
    union all
    select settings.config -> 'tiers' -> held.tier from settings, held where held.tier is not null
    union all
    select held.grants from held where held.grants is not null
  ),
  quotas as (
    select q.key,
           case when bool_or(jsonb_typeof(q.value) = 'null') then 'null'::jsonb
                else to_jsonb(max((q.value #>> '{}')::numeric)) end as value
    from sources s, jsonb_each(s.grants) q
    where q.key <> 'features'
    group by q.key
  )
  select coalesce((select jsonb_object_agg(q.key, q.value) from quotas q), '{}'::jsonb)
      || jsonb_build_object('features', coalesce(
           (select jsonb_agg(distinct f order by f)
            from sources s, jsonb_array_elements_text(coalesce(s.grants -> 'features', '[]'::jsonb)) f),
           '[]'::jsonb));
$$;
revoke execute on function private.effective_entitlements(uuid) from public;

-- One quota of an account's, null for no limit. A key that config does not name fails closed.
create function private.quota_of(p_user uuid, p_key text)
returns integer
language plpgsql stable security definer set search_path = ''
as $$
declare
  held jsonb := private.effective_entitlements(p_user);
begin
  if not held ? p_key then
    raise exception 'no entitlement is named %', p_key using errcode = 'invalid_parameter_value';
  end if;
  return (held ->> p_key)::integer;
end;
$$;
revoke execute on function private.quota_of(uuid, text) from public;

-- Worlds that come back rather than begin (a guest's, claimed at sign-up; one restored from the
-- trash) go past the tier's limit, up to the published fair-use number (D90, D100).
create function private.fair_use_worlds(p_user uuid)
returns integer
language sql stable security definer set search_path = ''
as $$
  select case when quota is null then null else greatest(quota, (c.config ->> 'fairUseWorlds')::integer) end
  from public.entitlement_config c, private.quota_of(p_user, 'maxWorlds') as quota;
$$;
revoke execute on function private.fair_use_worlds(uuid) from public;

-- The worlds an account owns outside the trash: what its limit counts.
create function private.owned_worlds(p_user uuid)
returns integer
language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from public.worlds w where w.owner_id = p_user and w.deleted_at is null;
$$;
revoke execute on function private.owned_worlds(uuid) from public;

-- Changes to an account's worlds one at a time, so a count holds from its check to the change.
create function private.hold_owned_worlds(p_user uuid)
returns void
language sql security definer set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('owned worlds ' || p_user::text, 0));
$$;
revoke execute on function private.hold_owned_worlds(uuid) from public;

create function private.refuse_past_world_limit(p_user uuid, p_limit integer)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_limit is not null and private.owned_worlds(p_user) >= p_limit then
    raise exception 'this account has as many cloud worlds as its plan allows'
      using errcode = 'program_limit_exceeded', hint = 'maxWorlds';
  end if;
end;
$$;
revoke execute on function private.refuse_past_world_limit(uuid, integer) from public;

-- Makes a world under the id the browser gave it, refused past a limit. The same id again is
-- the same world, and nothing happens.
create function private.add_world(p_id uuid, p_name text, p_limit integer)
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
  perform private.hold_owned_worlds(caller);
  select w.owner_id into existing_owner from public.worlds w where w.id = p_id;
  if found then
    if existing_owner is distinct from caller then
      raise exception 'a world with this id already exists' using errcode = '23505';
    end if;
    return;
  end if;
  perform private.refuse_past_world_limit(caller, p_limit);
  insert into public.worlds (id, owner_id, name) values (p_id, caller, btrim(p_name));
  insert into public.world_members (world_id, user_id, role) values (p_id, caller, 'owner');
end;
$$;
revoke execute on function private.add_world(uuid, text, integer) from public;

create or replace function public.create_world(p_id uuid, p_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.add_world(p_id, p_name, private.quota_of((select auth.uid()), 'maxWorlds'));
end;
$$;

-- A guest's world taken into the account at sign-up.
create function public.claim_world(p_id uuid, p_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.add_world(p_id, p_name, private.fair_use_worlds((select auth.uid())));
end;
$$;
revoke execute on function public.claim_world(uuid, text) from public, anon;
grant execute on function public.claim_world(uuid, text) to authenticated;

create or replace function public.restore_world(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  if private.world_role_of(p_id) is distinct from 'owner' then
    raise exception 'only the owner can restore a world' using errcode = 'insufficient_privilege';
  end if;
  if (select w.deleted_at from public.worlds w where w.id = p_id) is null then
    return;
  end if;
  perform private.hold_owned_worlds(caller);
  perform private.refuse_past_world_limit(caller, private.fair_use_worlds(caller));
  update public.worlds set deleted_at = null where id = p_id;
end;
$$;

-- A world's editors, refused past its owner's limit, counting those asked by email and not yet in.
-- A refusal at a limit names it in its hint, so the app tells it from other refusals.
create function private.refuse_past_editor_limit(p_world_id uuid, p_waiting integer)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  most integer := private.quota_of((select w.owner_id from public.worlds w where w.id = p_world_id), 'maxEditors');
begin
  perform pg_advisory_xact_lock(hashtextextended('editors ' || p_world_id::text, 0));
  if most is not null
     and (select count(*) from public.world_members m where m.world_id = p_world_id and m.role = 'editor') + p_waiting >= most then
    raise exception 'this world has as many editors as its owner''s plan allows'
      using errcode = 'program_limit_exceeded', hint = 'maxEditors';
  end if;
end;
$$;
revoke execute on function private.refuse_past_editor_limit(uuid, integer) from public;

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
  if invite.role = 'editor'
     and not exists (select 1 from public.world_members m where m.world_id = invite.world_id and m.user_id = caller) then
    perform private.refuse_past_editor_limit(invite.world_id, 0);
  end if;
  insert into public.world_members (world_id, user_id, role, invited_by)
  values (invite.world_id, caller, invite.role, invite.inviter)
  on conflict (world_id, user_id) do nothing;
  return invite.world_id;
end;
$$;

create or replace function public.set_member_role(p_world_id uuid, p_user_id uuid, p_role public.world_role)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_owner(p_world_id);
  if p_role = 'owner' then
    raise exception 'ownership is not given here' using errcode = 'insufficient_privilege';
  end if;
  if p_role = 'editor' and exists (
    select 1 from public.world_members m
    where m.world_id = p_world_id and m.user_id = p_user_id and m.role = 'viewer'
  ) then
    perform private.refuse_past_editor_limit(p_world_id, 0);
  end if;
  update public.world_members set role = p_role
  where world_id = p_world_id and user_id = p_user_id and role <> 'owner';
end;
$$;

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
  if p_role = 'editor' then
    perform private.refuse_past_editor_limit(
      p_world_id,
      (select count(*)::integer from public.world_email_invites i
       where i.world_id = p_world_id and i.role = 'editor' and i.email <> address)
    );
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

-- What the signed-in account may do, for the app to show before it asks.
create function public.my_entitlements()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select private.effective_entitlements((select auth.uid()))
  where (select auth.uid()) is not null and private.second_factor_satisfied();
$$;
revoke execute on function public.my_entitlements() from public, anon;
grant execute on function public.my_entitlements() to authenticated;
