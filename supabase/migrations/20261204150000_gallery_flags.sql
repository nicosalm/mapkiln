-- Flags and takedowns (PLAN D86, D92; DATA_MODEL §5). Anyone signed in flags a world in the
-- gallery once, with a reason, which only queues it for review in the admin area. An admin
-- dismisses its flags, or takes it down, audited before it runs: the world is made private, so it
-- leaves the gallery and its link, and its owner may not share it again, their share settings
-- saying why, until an admin lifts the takedown. A copyright notice from anyone files a report
-- through the policies' form (D92), which arrives later.

alter table public.worlds
  -- Why it was taken down, while it is: shown to its owner, and it keeps the world private.
  add column takedown_reason text;

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds on delete cascade,
  kind text not null check (kind in ('spam', 'offensive', 'copyright', 'other')),
  -- None for a notice from someone without an account, or once the reporter's account is gone.
  reporter_id uuid references public.profiles on delete set null,
  -- A flag's note; for a copyright notice, the claimant, the work and the sworn statements.
  details jsonb,
  status text not null default 'open'
    check (status in ('open', 'dismissed', 'taken_down', 'countered', 'restored')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  -- An admin's id, from config: no reference, so an admin may leave.
  resolved_by uuid
);
create unique index one_report_per_person on public.reports (world_id, reporter_id)
  where reporter_id is not null;
create index reports_reporter_id_idx on public.reports (reporter_id);
create index reports_open_idx on public.reports (world_id) where status = 'open';
alter table public.reports enable row level security;
revoke all on table public.reports from anon, authenticated;

create table public.takedowns (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds on delete cascade,
  -- The owner when it was taken down, whom a standing copyright takedown counts against (D92).
  owner_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('copyright', 'policy')),
  reason text not null,
  taken_at timestamptz not null default now(),
  taken_by uuid not null,
  countered_at timestamptz,
  restored_at timestamptz
);
create index takedowns_world_id_idx on public.takedowns (world_id);
create index takedowns_owner_id_idx on public.takedowns (owner_id);
alter table public.takedowns enable row level security;
revoke all on table public.takedowns from anon, authenticated;

-- How long a flag's note may be.
create function private.flag_note_max_length() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 500 $$;

-- A flag on a world in the gallery, once from each person signed in.
create function public.flag_world(p_world_id uuid, p_kind text, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if caller is null or not private.second_factor_satisfied() then
    raise exception 'sign in to flag a world' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from private.gallery_cards c where c.id = p_world_id) then
    raise exception 'that world is not in the gallery' using errcode = 'no_data_found';
  end if;
  if char_length(coalesce(note, '')) > private.flag_note_max_length() then
    raise exception 'a flag''s note is too long' using errcode = 'check_violation';
  end if;
  insert into public.reports (world_id, kind, reporter_id, details)
  values (p_world_id, p_kind, caller, case when note is null then null else jsonb_build_object('note', note) end);
end;
$$;

-- What the caller flagged a world as, if they have.
create function public.my_flag(p_world_id uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select r.kind from public.reports r
  where r.world_id = p_world_id and r.reporter_id = (select auth.uid());
$$;

-- Who may see the world beyond its members (D41, D86): nobody, anyone with its public link, or
-- anyone at all, from the gallery. A world taken down stays private until the takedown is lifted.
create or replace function public.set_visibility(p_world_id uuid, p_visibility text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  token text;
begin
  perform private.require_owner(p_world_id);
  if p_visibility not in ('private', 'link', 'listed') then
    raise exception 'a world is private, open to its link or listed in the gallery' using errcode = 'check_violation';
  end if;
  if p_visibility <> 'private'
     and exists (select 1 from public.worlds w where w.id = p_world_id and w.takedown_reason is not null) then
    raise exception 'this world was taken down' using errcode = 'insufficient_privilege', hint = 'takedown';
  end if;
  update public.worlds
  set visibility = p_visibility,
      public_token = case when p_visibility = 'link' then coalesce(public_token, private.new_token()) else public_token end,
      listed_at = case when p_visibility = 'listed' then coalesce(listed_at, now()) else listed_at end
  where id = p_world_id
  returning public_token into token;
  return case when p_visibility = 'link' then token end;
end;
$$;

-- The owner's view of how the world is shared: its visibility, its public link, and why it was
-- taken down while it is.
drop function public.world_sharing(uuid);
create function public.world_sharing(p_world_id uuid)
returns table (visibility text, public_token text, takedown_reason text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_owner(p_world_id);
  return query
    select w.visibility, w.public_token, w.takedown_reason from public.worlds w where w.id = p_world_id;
end;
$$;
revoke execute on function public.world_sharing(uuid) from public, anon;
grant execute on function public.world_sharing(uuid) to authenticated;

-- The admin area's queue: every world with flags still open, the newest first, with each flag.
create function public.admin_reports()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(q.world order by q.newest desc), '[]'::jsonb)
  from (
    select max(r.created_at) as newest,
           jsonb_build_object(
             'id', w.id,
             'name', w.name,
             'visibility', w.visibility,
             'ownerId', w.owner_id,
             'ownerName', p.display_name,
             'flags', jsonb_agg(
               jsonb_build_object('id', r.id, 'kind', r.kind, 'note', r.details ->> 'note', 'createdAt', r.created_at)
               order by r.created_at desc
             )
           ) as world
    from public.reports r
    join public.worlds w on w.id = r.world_id
    join public.profiles p on p.id = w.owner_id
    where r.status = 'open'
    group by w.id, p.display_name
  ) q;
$$;

-- An admin closes a world's open flags with nothing done; how many it closed.
create function public.admin_dismiss_reports(p_world uuid, p_admin uuid)
returns integer
language sql security definer set search_path = ''
as $$
  with closed as (
    update public.reports set status = 'dismissed', resolved_at = now(), resolved_by = p_admin
    where world_id = p_world and status = 'open'
    returning 1
  )
  select count(*)::integer from closed;
$$;

-- An admin takes a world down: made private, so it leaves the gallery and its link and whoever is
-- viewing it from there is turned away, its open flags closed as taken down. Gives what the
-- owner's email says: their address and the world's name.
create function public.admin_take_down(p_world uuid, p_admin uuid, p_reason text, p_kind text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  taken record;
begin
  select w.owner_id, w.name::text as name into taken from public.worlds w where w.id = p_world for update;
  if not found then
    raise exception 'no such world' using errcode = 'no_data_found';
  end if;
  insert into public.takedowns (world_id, owner_id, kind, reason, taken_by)
  values (p_world, taken.owner_id, p_kind, p_reason, p_admin);
  update public.worlds set visibility = 'private', takedown_reason = p_reason where id = p_world;
  update public.reports set status = 'taken_down', resolved_at = now(), resolved_by = p_admin
  where world_id = p_world and status = 'open';
  return jsonb_build_object(
    'ownerEmail', (select u.email from auth.users u where u.id = taken.owner_id),
    'worldName', taken.name
  );
end;
$$;

-- The worlds taken down now, the latest first: what an admin may lift.
create function public.admin_takedowns()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', w.id,
    'name', w.name,
    'ownerId', w.owner_id,
    'ownerName', p.display_name,
    'reason', w.takedown_reason,
    'takenAt', (select max(t.taken_at) from public.takedowns t where t.world_id = w.id)
  ) order by w.updated_at desc), '[]'::jsonb)
  from public.worlds w
  join public.profiles p on p.id = w.owner_id
  where w.takedown_reason is not null;
$$;

-- An admin lifts a world's takedown: its owner may share it again. It stays private until they do.
create function public.admin_lift_takedown(p_world uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  update public.takedowns set restored_at = now() where world_id = p_world and restored_at is null;
  update public.worlds set takedown_reason = null where id = p_world and takedown_reason is not null;
  return found;
end;
$$;

-- An account's worlds in the admin area say why each was taken down, while it is.
create or replace function public.admin_account(p_user uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', u.id,
    'email', u.email,
    'displayName', p.display_name,
    'createdAt', u.created_at,
    'lastSignInAt', u.last_sign_in_at,
    'suspendedAt', p.suspended_at,
    'secondFactor', exists (
      select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'
    ),
    'worlds', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id,
        'name', w.name,
        'docBytes', w.doc_bytes,
        'visibility', w.visibility,
        'updatedAt', w.updated_at,
        'deletedAt', w.deleted_at,
        'takedownReason', w.takedown_reason,
        'members', (select count(*) from public.world_members m where m.world_id = w.id)
      ) order by w.updated_at desc)
      from public.worlds w where w.owner_id = u.id
    ), '[]'::jsonb),
    'memberships', (
      select count(*) from public.world_members m where m.user_id = u.id and m.role <> 'owner'
    ),
    'entitlements', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id,
        'source', e.source,
        'product', e.product,
        'tier', e.tier,
        'grants', e.grants,
        'reason', e.reason,
        'grantedBy', e.granted_by,
        'startsAt', e.starts_at,
        'endsAt', e.ends_at
      ) order by e.created_at desc)
      from public.entitlements e where e.user_id = u.id
    ), '[]'::jsonb),
    'effective', private.effective_entitlements(u.id),
    -- Postgres's clock, by which rows run and end: the page tells running from ended by it.
    'now', now()
  )
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = p_user;
$$;

revoke execute on function public.flag_world(uuid, text, text), public.my_flag(uuid) from public, anon;
grant execute on function public.flag_world(uuid, text, text), public.my_flag(uuid) to authenticated;
revoke execute on function
  public.admin_reports(), public.admin_dismiss_reports(uuid, uuid), public.admin_takedowns(),
  public.admin_take_down(uuid, uuid, text, text), public.admin_lift_takedown(uuid)
  from public, anon, authenticated;
grant execute on function
  public.admin_reports(), public.admin_dismiss_reports(uuid, uuid), public.admin_takedowns(),
  public.admin_take_down(uuid, uuid, text, text), public.admin_lift_takedown(uuid)
  to service_role;
