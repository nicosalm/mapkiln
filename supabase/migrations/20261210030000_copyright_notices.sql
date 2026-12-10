-- Copyright notices, counter-notices and strikes (PLAN D92; DATA_MODEL §5). Anyone, signed in or
-- not, sends a notice that a world infringes, which joins the admin area's queue beside the
-- gallery's flags. A takedown for copyright that stands is a strike against whoever owned the
-- world then, and outlives the world. The owner answers with a counter-notice, which staff send on
-- to whoever sent the notice; once the takedown is lifted it no longer counts.

-- How many standing copyright takedowns close an account.
create function private.strikes_to_close() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 3 $$;

-- How long a notice's or a counter-notice's longer parts may be: the work, what infringes it, a
-- postal address.
create function private.notice_text_max_length() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 2000 $$;

-- And its shorter ones: a name, an email address, a telephone number, a signature.
create function private.notice_line_max_length() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 300 $$;

-- The most notices that wait on one world at a time: past it, a claim goes to the agent by post
-- or email, so a form anyone can send cannot bury the queue.
create function private.open_notices_per_world() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 5 $$;

alter table public.reports
  -- The takedown that closed it, so a counter-notice finds whose notice it answers.
  add column takedown_id uuid references public.takedowns on delete set null;
create index reports_takedown_id_idx on public.reports (takedown_id);

alter table public.takedowns
  -- The owner's counter-notice: who answers, how to reach them and their signature.
  add column counter jsonb,
  -- When staff sent the counter-notice on to whoever sent the notice.
  add column counter_sent_at timestamptz;

-- A strike stands though its world is deleted: the takedown outlives the world.
alter table public.takedowns alter column world_id drop not null;
alter table public.takedowns drop constraint takedowns_world_id_fkey;
alter table public.takedowns
  add constraint takedowns_world_id_fkey foreign key (world_id) references public.worlds on delete set null;

-- A person's standing copyright takedowns: each a strike until it is lifted.
create function private.standing_strikes(p_owner uuid)
returns integer
language sql stable set search_path = ''
as $$
  select count(*)::integer from public.takedowns t
  where t.owner_id = p_owner and t.kind = 'copyright' and t.restored_at is null;
$$;
revoke execute on function private.standing_strikes(uuid) from public;

-- A copyright notice from anyone, with an account or without: the work, what in the world
-- infringes it, who says so and how to reach them, and their signature, which the form sets under
-- the two statements a notice has to make. It joins the queue of the world's flags, and names no
-- account, so it is no one's flag.
create function public.file_copyright_notice(
  p_world_id uuid, p_work text, p_infringing text, p_name text, p_email text,
  p_address text, p_phone text, p_signature text
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  work text := btrim(coalesce(p_work, ''));
  infringing text := btrim(coalesce(p_infringing, ''));
  claimant text := btrim(coalesce(p_name, ''));
  email text := btrim(coalesce(p_email, ''));
  address text := btrim(coalesce(p_address, ''));
  phone text := btrim(coalesce(p_phone, ''));
  signature text := btrim(coalesce(p_signature, ''));
begin
  if not exists (select 1 from public.worlds w where w.id = p_world_id and w.deleted_at is null) then
    raise exception 'no world is at that address' using errcode = 'no_data_found';
  end if;
  if work = '' or infringing = '' or claimant = '' or signature = '' or position('@' in email) < 2 then
    raise exception 'a notice gives the work, what infringes it, a name, an email address and a signature'
      using errcode = 'check_violation';
  end if;
  if greatest(char_length(work), char_length(infringing), char_length(address)) > private.notice_text_max_length()
     or greatest(char_length(claimant), char_length(email), char_length(phone), char_length(signature))
        > private.notice_line_max_length() then
    raise exception 'a part of the notice is too long' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.reports r
      where r.world_id = p_world_id and r.status = 'open' and r.details ? 'notice')
     >= private.open_notices_per_world() then
    raise exception 'this world has notices waiting for review' using errcode = 'check_violation', hint = 'waiting';
  end if;
  insert into public.reports (world_id, kind, details)
  values (p_world_id, 'copyright', jsonb_build_object('notice', jsonb_strip_nulls(jsonb_build_object(
    'work', work,
    'infringing', infringing,
    'name', claimant,
    'email', email,
    'address', nullif(address, ''),
    'phone', nullif(phone, ''),
    'signature', signature
  ))));
end;
$$;

-- An admin takes a world down, for a breach of the terms or for copyright: made private, its open
-- flags and notices closed and tied to the takedown. A world already taken down is not taken down
-- again, so one claim is never two strikes. Gives what the owner's email says, and for copyright
-- how many strikes now stand against them and whether that closes the account.
create or replace function public.admin_take_down(p_world uuid, p_admin uuid, p_reason text, p_kind text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  taken record;
  takedown uuid;
  strikes integer;
begin
  select w.owner_id, w.name::text as name, w.takedown_reason into taken
  from public.worlds w where w.id = p_world for update;
  if not found then
    raise exception 'no such world' using errcode = 'no_data_found';
  end if;
  if taken.takedown_reason is not null then
    raise exception 'that world is already taken down' using errcode = 'check_violation';
  end if;
  insert into public.takedowns (world_id, owner_id, kind, reason, taken_by)
  values (p_world, taken.owner_id, p_kind, p_reason, p_admin)
  returning id into takedown;
  update public.worlds set visibility = 'private', takedown_reason = p_reason where id = p_world;
  update public.reports
  set status = 'taken_down', resolved_at = now(), resolved_by = p_admin, takedown_id = takedown
  where world_id = p_world and status = 'open';
  strikes := private.standing_strikes(taken.owner_id);
  return jsonb_build_object(
    'ownerId', taken.owner_id,
    'ownerEmail', (select u.email from auth.users u where u.id = taken.owner_id),
    'worldName', taken.name,
    'strikes', strikes,
    'closes', p_kind = 'copyright' and strikes >= private.strikes_to_close()
  );
end;
$$;

-- An admin lifts a world's takedown: its owner may share it again, it no longer counts as a
-- strike, and the notices it answered are marked restored. It stays private until its owner
-- shares it.
create or replace function public.admin_lift_takedown(p_world uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  update public.reports r set status = 'restored'
  from public.takedowns t
  where r.takedown_id = t.id and t.world_id = p_world and t.restored_at is null;
  update public.takedowns set restored_at = now() where world_id = p_world and restored_at is null;
  update public.worlds set takedown_reason = null where id = p_world and takedown_reason is not null;
  return found;
end;
$$;

-- The standing copyright takedowns of the caller's own worlds, for the form that answers one:
-- which world, why, when, and when it was answered if it has been.
create function public.my_copyright_takedowns()
returns table (world_id uuid, world_name text, reason text, taken_at timestamptz, countered_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select w.id, w.name::text, t.reason, t.taken_at, t.countered_at
  from public.takedowns t
  join public.worlds w on w.id = t.world_id
  where w.owner_id = (select auth.uid()) and t.owner_id = w.owner_id
    and t.kind = 'copyright' and t.restored_at is null and w.deleted_at is null
    and private.second_factor_satisfied()
  order by t.taken_at desc, w.id;
$$;

-- A world's owner answers its copyright takedown with a counter-notice: their name, postal
-- address and telephone number, and their signature, which the form sets under the statements a
-- counter-notice has to make. One answer to a takedown; staff send it on.
create function public.file_counter_notice(
  p_world_id uuid, p_name text, p_address text, p_phone text, p_signature text
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  owner_name text := btrim(coalesce(p_name, ''));
  address text := btrim(coalesce(p_address, ''));
  phone text := btrim(coalesce(p_phone, ''));
  signature text := btrim(coalesce(p_signature, ''));
  answered uuid;
begin
  if caller is null or not private.second_factor_satisfied() then
    raise exception 'sign in to answer a takedown' using errcode = 'insufficient_privilege';
  end if;
  if owner_name = '' or address = '' or phone = '' or signature = '' then
    raise exception 'a counter-notice gives a name, a postal address, a telephone number and a signature'
      using errcode = 'check_violation';
  end if;
  if char_length(address) > private.notice_text_max_length()
     or greatest(char_length(owner_name), char_length(phone), char_length(signature))
        > private.notice_line_max_length() then
    raise exception 'a part of the counter-notice is too long' using errcode = 'check_violation';
  end if;
  update public.takedowns t
  set countered_at = now(),
      counter = jsonb_build_object('name', owner_name, 'address', address, 'phone', phone, 'signature', signature)
  from public.worlds w
  where w.id = p_world_id and t.world_id = w.id and w.owner_id = caller and t.owner_id = caller
    and t.kind = 'copyright' and t.restored_at is null and t.countered_at is null
  returning t.id into answered;
  if answered is null then
    raise exception 'no copyright takedown of that world waits for an answer' using errcode = 'no_data_found';
  end if;
  update public.reports set status = 'countered' where takedown_id = answered and status = 'taken_down';
end;
$$;

-- What the email that sends a counter-notice on holds: the world, the answer, when it came, and
-- the address of everyone whose notice the takedown answered.
create function public.admin_counter_notice(p_world uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'worldName', w.name,
    'counteredAt', t.countered_at,
    'counter', t.counter,
    'claimants', coalesce((
      select jsonb_agg(distinct r.details -> 'notice' ->> 'email')
      from public.reports r
      where r.takedown_id = t.id and r.details ? 'notice'
    ), '[]'::jsonb)
  )
  from public.takedowns t
  join public.worlds w on w.id = t.world_id
  where t.world_id = p_world and t.restored_at is null and t.countered_at is not null;
$$;

-- Marks a counter-notice as sent on; false where none waits.
create function public.admin_mark_counter_sent(p_world uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  update public.takedowns set counter_sent_at = now()
  where world_id = p_world and restored_at is null and countered_at is not null;
  return found;
end;
$$;

-- The queue now gives each copyright notice whole, and says of a world whether it is already
-- taken down.
create or replace function public.admin_flagged(p_limit integer, p_offset integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with flagged as (
    select r.world_id, max(r.created_at) as newest, count(*) as open_flags
    from public.reports r
    where r.status = 'open'
    group by r.world_id
  )
  select jsonb_build_object(
    'total', (select count(*) from flagged),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id,
        'name', w.name,
        'visibility', w.visibility,
        'takenDown', w.takedown_reason is not null,
        'ownerId', w.owner_id,
        'ownerName', p.display_name,
        'flagCount', q.open_flags,
        'flags', (
          select jsonb_agg(jsonb_build_object(
            'id', r.id, 'kind', r.kind, 'note', r.details ->> 'note', 'notice', r.details -> 'notice',
            'createdAt', r.created_at
          ) order by r.created_at desc, r.id)
          from (
            select * from public.reports r
            where r.world_id = w.id and r.status = 'open'
            order by r.created_at desc, r.id
            limit private.flags_shown()
          ) r
        )
      ) order by q.newest desc, w.id)
      from (
        select * from flagged order by newest desc, world_id
        limit private.page_limit(p_limit) offset greatest(p_offset, 0)
      ) q
      join public.worlds w on w.id = q.world_id
      join public.profiles p on p.id = w.owner_id
    ), '[]'::jsonb)
  );
$$;

-- The worlds taken down now say what for, how many strikes stand against the owner of one taken
-- down for copyright, and the owner's answer once there is one.
create or replace function public.admin_taken_down(p_limit integer, p_offset integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with taken as (
    select w.id, w.name, w.owner_id, w.takedown_reason, t.kind, t.taken_at, t.countered_at,
           t.counter, t.counter_sent_at
    from public.worlds w
    left join lateral (
      select * from public.takedowns t
      where t.world_id = w.id and t.restored_at is null
      order by t.taken_at desc
      limit 1
    ) t on true
    where w.takedown_reason is not null
  )
  select jsonb_build_object(
    'total', (select count(*) from taken),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'name', t.name,
        'ownerId', t.owner_id,
        'ownerName', p.display_name,
        'reason', t.takedown_reason,
        'takenAt', t.taken_at,
        'kind', t.kind,
        'strikes', case when t.kind = 'copyright' then private.standing_strikes(t.owner_id) end,
        'counteredAt', t.countered_at,
        'counter', t.counter,
        'counterSentAt', t.counter_sent_at
      ) order by t.taken_at desc nulls last, t.id)
      from (
        select * from taken order by taken_at desc nulls last, id
        limit private.page_limit(p_limit) offset greatest(p_offset, 0)
      ) t
      join public.profiles p on p.id = t.owner_id
    ), '[]'::jsonb)
  );
$$;

-- The owner's view of how the world is shared now says what a takedown was for, so the share
-- settings lead to the answer form for a copyright one.
drop function public.world_sharing(uuid);
create function public.world_sharing(p_world_id uuid)
returns table (visibility text, public_token text, takedown_reason text, takedown_kind text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_owner(p_world_id);
  return query
    select w.visibility, w.public_token, w.takedown_reason,
           (select t.kind from public.takedowns t
            where t.world_id = w.id and t.restored_at is null
            order by t.taken_at desc limit 1)
    from public.worlds w where w.id = p_world_id;
end;
$$;

revoke execute on function
  public.file_copyright_notice(uuid, text, text, text, text, text, text, text),
  public.my_copyright_takedowns(), public.file_counter_notice(uuid, text, text, text, text),
  public.world_sharing(uuid)
  from public, anon;
grant execute on function public.file_copyright_notice(uuid, text, text, text, text, text, text, text)
  to anon, authenticated;
grant execute on function
  public.my_copyright_takedowns(), public.file_counter_notice(uuid, text, text, text, text),
  public.world_sharing(uuid)
  to authenticated;
revoke execute on function public.admin_counter_notice(uuid), public.admin_mark_counter_sent(uuid)
  from public, anon, authenticated;
grant execute on function public.admin_counter_notice(uuid), public.admin_mark_counter_sent(uuid)
  to service_role;
