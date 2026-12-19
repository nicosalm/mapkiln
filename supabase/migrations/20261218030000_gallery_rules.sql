-- The gallery's rules against abuse (PLAN D130), each run here so no client can step round it. An
-- account lists a world once it is 3 days old and votes once it is a day old, so an account made
-- to post or to vote must wait. An account flags at most 5 worlds a day, so no one floods the
-- review queue, and a flag still only queues a world for staff: nothing is hidden by flags alone,
-- which would let anyone take a world down.

-- Days an account waits from sign-up before it lists a world, and before it votes.
create function private.listing_account_days() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 3 $$;

create function private.voting_account_days() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 1 $$;

-- Worlds an account may flag in a UTC day.
create function private.flags_per_day() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 5 $$;

-- Whether an account signed up less than this many days ago.
create function private.account_younger_than(p_user uuid, p_days integer) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_user and p.created_at > now() - make_interval(days => p_days)
  )
$$;
revoke execute on function private.account_younger_than(uuid, integer) from public;

-- Who may see the world beyond its members (D41, D86): nobody, anyone with its public link, or
-- anyone at all, from the gallery. A world taken down stays private until the takedown is lifted,
-- and an account lists once it is old enough.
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
  if p_visibility = 'listed'
     and not exists (select 1 from public.worlds w where w.id = p_world_id and w.visibility = 'listed')
     and private.account_younger_than((select auth.uid()), private.listing_account_days()) then
    raise exception 'an account lists worlds % days after it signs up', private.listing_account_days()
      using errcode = 'program_limit_exceeded', hint = 'listingAge';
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

-- A vote, from an account at least a day old; taking one back is never refused.
create or replace function public.vote_for_world(p_world_id uuid, p_vote boolean)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  votes integer;
begin
  if caller is null or not private.second_factor_satisfied() then
    raise exception 'sign in to vote' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from private.gallery_cards c where c.id = p_world_id) then
    raise exception 'that world is not in the gallery' using errcode = 'no_data_found';
  end if;
  if p_vote then
    if exists (select 1 from public.world_members m where m.world_id = p_world_id and m.user_id = caller) then
      raise exception 'no one votes for a world they are in' using errcode = 'insufficient_privilege';
    end if;
    if private.account_younger_than(caller, private.voting_account_days()) then
      raise exception 'an account votes % day after it signs up', private.voting_account_days()
        using errcode = 'program_limit_exceeded', hint = 'votingAge';
    end if;
    insert into public.world_votes (world_id, user_id) values (p_world_id, caller) on conflict do nothing;
  else
    delete from public.world_votes where world_id = p_world_id and user_id = caller;
  end if;
  select w.vote_count into votes from public.worlds w where w.id = p_world_id;
  return votes;
end;
$$;

-- A flag on a world in the gallery, once from each person signed in and at most 5 a day from
-- each. It answers whether this is the world's first flag waiting for review, so staff can be told
-- of a world as soon as anyone flags it.
drop function public.flag_world(uuid, text, text);
create function public.flag_world(p_world_id uuid, p_kind text, p_note text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  note text := nullif(btrim(coalesce(p_note, '')), '');
  first boolean;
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
  perform private.count_toward(caller, 'flags', date_trunc('day', now(), 'UTC'), private.flags_per_day());
  first := not exists (select 1 from public.reports r where r.world_id = p_world_id and r.status = 'open');
  insert into public.reports (world_id, kind, reporter_id, details)
  values (p_world_id, p_kind, caller, case when note is null then null else jsonb_build_object('note', note) end);
  return first;
end;
$$;
revoke execute on function public.flag_world(uuid, text, text) from public, anon;
grant execute on function public.flag_world(uuid, text, text) to authenticated;
