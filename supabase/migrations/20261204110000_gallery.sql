-- The gallery (PLAN D86; DATA_MODEL §5): a world its owner lists from its share settings shows as a
-- card to anyone, opens to anyone at its own address, and takes one upvote from each signed-in
-- person not in it. Its votes are its owner's karma, summed live, so karma moves with ownership and
-- drops when a world is unlisted, trashed or deleted. A suspended owner's worlds leave it.

alter table public.worlds
  -- When the world first entered the gallery, kept on listing again, so Hot cannot be bumped.
  add column listed_at timestamptz,
  -- The votes' cache, written by their trigger alone: column privileges keep everyone else off it.
  add column vote_count integer not null default 0;

create table public.world_votes (
  world_id uuid not null references public.worlds on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (world_id, user_id)
);
create index world_votes_user_id_idx on public.world_votes (user_id);
alter table public.world_votes enable row level security;
revoke all on table public.world_votes from anon, authenticated;

create function private.count_vote()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.worlds
  set vote_count = vote_count + case when tg_op = 'INSERT' then 1 else -1 end
  where id = coalesce(new.world_id, old.world_id);
  return null;
end;
$$;
revoke execute on function private.count_vote() from public;
create trigger count_vote
  after insert or delete on public.world_votes
  for each row execute function private.count_vote();

-- What the founder lifetime is called where it is bought or granted (PLAN D87): its holder's mark.
create function private.founder_product() returns text
language sql immutable parallel safe set search_path = ''
as $$ select 'founder_lifetime' $$;

-- Hot ranks by votes over age, as Hacker News does: votes / (hours listed + offset) ^ gravity.
create function private.hot_offset_hours() returns double precision
language sql immutable parallel safe set search_path = ''
as $$ select 2.0::double precision $$;

create function private.hot_gravity() returns double precision
language sql immutable parallel safe set search_path = ''
as $$ select 1.8::double precision $$;

create function private.hot_score(p_votes integer, p_listed_at timestamptz)
returns double precision
language sql stable parallel safe set search_path = ''
as $$
  select p_votes / power(
    extract(epoch from now() - p_listed_at)::double precision / 3600 + private.hot_offset_hours(),
    private.hot_gravity()
  );
$$;

-- The most cards one request reads.
create function private.gallery_page_max() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 60 $$;

-- A text that names a uuid as that uuid, any other as none. Never raises, so a token of another
-- shape can be asked of a uuid column.
create function private.as_uuid(p_text text)
returns uuid
language plpgsql immutable set search_path = ''
as $$
begin
  return p_text::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;

-- Every world in the gallery, with what its card shows. Read only by the functions below, run
-- with their owner's rights: nothing of profiles or entitlements reaches anyone beyond these columns.
create view private.gallery_cards as
  select w.id, w.name::text as name, w.description::text as description, w.listed_at,
         w.vote_count as votes, w.owner_id, p.display_name::text as owner_name,
         exists (
           select 1 from public.entitlements e
           where e.user_id = w.owner_id and e.product = private.founder_product()
             and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())
         ) as founder
  from public.worlds w
  join public.profiles p on p.id = w.owner_id
  where w.visibility = 'listed' and w.deleted_at is null and p.suspended_at is null;

-- The cards as someone sees them: whether they have voted for each, and whether they are in it,
-- which keeps them from voting for it.
create function private.gallery_rows(p_caller uuid)
returns table (
  id uuid, name text, description text, listed_at timestamptz, votes integer,
  owner_id uuid, owner_name text, founder boolean, voted boolean, member boolean
)
language sql stable set search_path = ''
as $$
  select c.id, c.name, c.description, c.listed_at, c.votes, c.owner_id, c.owner_name, c.founder,
         exists (select 1 from public.world_votes v where v.world_id = c.id and v.user_id = p_caller),
         exists (select 1 from public.world_members m where m.world_id = c.id and m.user_id = p_caller)
  from private.gallery_cards c;
$$;
revoke execute on function private.gallery_rows(uuid) from public;

-- The gallery, Hot or New, a page at a time, for anyone.
create function public.gallery(p_order text, p_limit integer, p_offset integer)
returns table (
  id uuid, name text, description text, listed_at timestamptz, votes integer,
  owner_id uuid, owner_name text, founder boolean, voted boolean, member boolean
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_order not in ('hot', 'new') then
    raise exception 'the gallery is ordered hot or new' using errcode = 'check_violation';
  end if;
  return query
    select r.*
    from private.gallery_rows((select auth.uid())) r
    order by case when p_order = 'hot' then private.hot_score(r.votes, r.listed_at) end desc nulls last,
             r.listed_at desc, r.id
    limit least(greatest(p_limit, 0), private.gallery_page_max())
    offset greatest(p_offset, 0);
end;
$$;

-- One world of the gallery, as its card shows it; none for a world not in it.
create function public.gallery_card(p_world_id uuid)
returns table (
  id uuid, name text, description text, listed_at timestamptz, votes integer,
  owner_id uuid, owner_name text, founder boolean, voted boolean, member boolean
)
language sql stable security definer set search_path = ''
as $$
  select r.* from private.gallery_rows((select auth.uid())) r where r.id = p_world_id;
$$;

-- An upvote given or taken back; the world's votes after it. Only someone signed in votes, once
-- for a world in the gallery, and never for one they are in. A vote given before joining may still
-- be taken back.
create function public.vote_for_world(p_world_id uuid, p_vote boolean)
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
    insert into public.world_votes (world_id, user_id) values (p_world_id, caller) on conflict do nothing;
  else
    delete from public.world_votes where world_id = p_world_id and user_id = caller;
  end if;
  select w.vote_count into votes from public.worlds w where w.id = p_world_id;
  return votes;
end;
$$;

-- The votes on the listed worlds the caller owns: their karma, which their own account menu shows.
create function public.my_karma()
returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(c.votes), 0)::integer from private.gallery_cards c where c.owner_id = (select auth.uid());
$$;

-- Who may see the world beyond its members (D41, D86): nobody, anyone with its public link, or
-- anyone at all, from the gallery. The link's token is made the first time it is needed, and the
-- time a world is first listed is kept.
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
  update public.worlds
  set visibility = p_visibility,
      public_token = case when p_visibility = 'link' then coalesce(public_token, private.new_token()) else public_token end,
      listed_at = case when p_visibility = 'listed' then coalesce(listed_at, now()) else listed_at end
  where id = p_world_id
  returning public_token into token;
  return case when p_visibility = 'link' then token end;
end;
$$;

-- The world a link opens to view: its public link while it is shared, an admin's token while it
-- lasts, whatever the world's sharing, or the world's own id while it is in the gallery.
create or replace function public.public_world(p_token text)
returns table (id uuid, name text)
language sql stable security definer set search_path = ''
as $$
  select w.id, w.name::text
  from public.worlds w
  where w.public_token = p_token and w.visibility <> 'private' and w.deleted_at is null
  union all
  select w.id, w.name::text
  from public.admin_view_tokens t
  join public.worlds w on w.id = t.world_id
  where t.token = p_token and t.expires_at > now()
  union all
  select c.id, c.name
  from private.gallery_cards c
  where c.id = private.as_uuid(p_token);
$$;

-- A suspension takes the account's worlds out of the gallery: whoever is viewing one from there
-- is turned away, as when a world is unlisted.
create or replace function public.admin_mark_suspended(p_user uuid, p_suspended boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles set suspended_at = case when p_suspended then now() end where id = p_user;
  perform private.refresh_room(w.id) from public.worlds w where w.owner_id = p_user and w.visibility = 'listed';
end;
$$;

revoke execute on function
  public.gallery(text, integer, integer), public.gallery_card(uuid),
  public.vote_for_world(uuid, boolean), public.my_karma()
  from public, anon;
grant execute on function public.gallery(text, integer, integer), public.gallery_card(uuid)
  to anon, authenticated;
grant execute on function public.vote_for_world(uuid, boolean), public.my_karma() to authenticated;
