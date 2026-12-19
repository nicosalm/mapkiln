-- An avatar is an identicon drawn from the account's id, or one photo its owner uploads (PLAN
-- D54, Nico's call, 2026-12-18): a sign-in provider's photo is not something most people think
-- they share by signing up, so it is no longer taken. The photo lies in R2 under the account's own
-- prefix, the app's server storing it before `set_photo` names it here; only the newest is kept,
-- the room deleting every other once the key changes or the account goes. Changes are counted as
-- names are, a few a day.

alter table public.profiles
  add column photo_key text,
  add column photo_shown boolean not null default false,
  add constraint profiles_photo_key_check
    check (photo_key is null or photo_key ~ ('^avatars/' || id::text || '/[A-Za-z0-9_-]{22}\.(webp|png)$')),
  add constraint profiles_photo_shown_check check (not photo_shown or photo_key is not null);
grant select (photo_key, photo_shown) on table public.profiles to authenticated;

-- The provider's photo is no longer copied in, nor chosen.
drop trigger follow_identity_photo on auth.identities;
drop function private.follow_identity_photo();
drop function public.choose_avatar(text);
drop function private.photo_of(jsonb);

create or replace function private.create_profile()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  given text := coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    new.raw_user_meta_data ->> 'user_name',
    split_part(new.email, '@', 1)
  );
  attempts constant integer := 5;
begin
  for attempt in 1 .. attempts loop
    begin
      insert into public.profiles (id, display_name, username)
      values (
        new.id,
        nullif(left(btrim(given), private.display_name_max_length()), ''),
        private.free_username(
          new.raw_user_meta_data ->> 'user_name',
          new.raw_user_meta_data ->> 'preferred_username',
          new.raw_user_meta_data ->> 'full_name',
          new.raw_user_meta_data ->> 'name',
          split_part(new.email, '@', 1)
        )
      );
      return new;
    exception when unique_violation then
      if attempt = attempts then raise; end if;
    end;
  end loop;
end;
$$;

-- The people in a world, each with their username and the photo they show.
drop function public.world_people(uuid);
create function public.world_people(p_world_id uuid)
returns table (user_id uuid, role public.world_role, display_name text, username text, photo text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.world_role_of(p_world_id) is null then
    raise exception 'not a member of this world' using errcode = 'insufficient_privilege';
  end if;
  return query
    select m.user_id, m.role, p.display_name::text, p.username,
           case when p.photo_shown then p.photo_key end
    from public.world_members m
    join public.profiles p on p.id = m.user_id
    where m.world_id = p_world_id
    order by m.role, m.created_at;
end;
$$;
revoke execute on function public.world_people(uuid) from public, anon;
grant execute on function public.world_people(uuid) to authenticated;

drop function public.world_history(uuid);
create function public.world_history(p_world_id uuid)
returns table (
  id uuid, kind text, name text, doc_bytes integer, created_at timestamptz,
  created_by uuid, creator_name text, creator_photo text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if coalesce(private.world_role_of(p_world_id) not in ('owner', 'editor'), true) then
    raise exception 'only those who may edit a world see its versions' using errcode = 'insufficient_privilege';
  end if;
  return query
    select v.id, v.kind, v.name, v.doc_bytes, v.created_at, v.created_by,
           p.display_name::text, case when p.photo_shown then p.photo_key end
    from public.world_versions v
    left join public.profiles p on p.id = v.created_by
    where v.world_id = p_world_id
    order by v.created_at desc, v.id;
end;
$$;
revoke execute on function public.world_history(uuid) from public, anon;
grant execute on function public.world_history(uuid) to authenticated;

-- The gallery's cards, now with the photo their owner shows: it is served from MapKiln's own
-- address, so no viewer's address reaches anyone else.
drop function public.gallery(text, integer, integer);
drop function public.gallery_card(uuid);
drop function private.gallery_rows(uuid);
drop view private.gallery_cards;

create view private.gallery_cards as
  select w.id, w.name::text as name, w.description::text as description, w.listed_at,
         w.vote_count as votes, w.owner_id, p.display_name::text as owner_name,
         case when p.photo_shown then p.photo_key end as owner_photo, w.card_drawn_at
  from public.worlds w
  join public.profiles p on p.id = w.owner_id
  where w.visibility = 'listed' and w.deleted_at is null and p.suspended_at is null;

create function private.gallery_rows(p_caller uuid)
returns table (
  id uuid, name text, description text, listed_at timestamptz, votes integer, owner_id uuid,
  owner_name text, owner_photo text, voted boolean, member boolean, card_drawn_at timestamptz
)
language sql stable set search_path = ''
as $$
  select c.id, c.name, c.description, c.listed_at, c.votes, c.owner_id, c.owner_name, c.owner_photo,
         exists (select 1 from public.world_votes v where v.world_id = c.id and v.user_id = p_caller),
         exists (select 1 from public.world_members m where m.world_id = c.id and m.user_id = p_caller),
         c.card_drawn_at
  from private.gallery_cards c;
$$;
revoke execute on function private.gallery_rows(uuid) from public;

create function public.gallery(p_order text, p_limit integer, p_offset integer)
returns table (
  id uuid, name text, description text, listed_at timestamptz, votes integer, owner_id uuid,
  owner_name text, owner_photo text, voted boolean, member boolean, card_drawn_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_order not in ('latest', 'score') then
    raise exception 'the gallery is ordered latest or score' using errcode = 'check_violation';
  end if;
  return query
    select r.*
    from private.gallery_rows((select auth.uid())) r
    order by case when p_order = 'score' then r.votes end desc nulls last, r.listed_at desc, r.id
    limit least(greatest(p_limit, 0), private.gallery_page_max())
    offset greatest(p_offset, 0);
end;
$$;

create function public.gallery_card(p_world_id uuid)
returns table (
  id uuid, name text, description text, listed_at timestamptz, votes integer, owner_id uuid,
  owner_name text, owner_photo text, voted boolean, member boolean, card_drawn_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select r.* from private.gallery_rows((select auth.uid())) r where r.id = p_world_id;
$$;

revoke execute on function public.gallery(text, integer, integer), public.gallery_card(uuid) from public;
grant execute on function public.gallery(text, integer, integer), public.gallery_card(uuid)
  to anon, authenticated;

-- avatar_url, avatar_hidden and avatar_source are dropped once the app that reads them is gone
-- (supabase/later/drop_replaced_columns.sql).

-- A photo uploaded counts toward the account's changes of the day, as a name does.
create function private.photo_changes_per_day() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 5 $$;

-- Names the photo the app's server has just stored for the caller, and shows it.
create function public.set_photo(p_key text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  if caller is null or not private.second_factor_satisfied() then
    raise exception 'sign in to change your photo' using errcode = 'insufficient_privilege';
  end if;
  perform private.count_toward(caller, 'photoChanges', date_trunc('day', now(), 'UTC'), private.photo_changes_per_day());
  update public.profiles set photo_key = p_key, photo_shown = true where id = caller;
end;
$$;

-- Shows the caller's photo, or their identicon in its place; the photo is kept either way.
create function public.show_photo(p_shown boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  if caller is null or not private.second_factor_satisfied() then
    raise exception 'sign in to change your avatar' using errcode = 'insufficient_privilege';
  end if;
  update public.profiles set photo_shown = p_shown and photo_key is not null where id = caller;
end;
$$;

create function public.remove_photo()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  if caller is null or not private.second_factor_satisfied() then
    raise exception 'sign in to remove your photo' using errcode = 'insufficient_privilege';
  end if;
  update public.profiles set photo_key = null, photo_shown = false where id = caller;
end;
$$;

revoke execute on function public.set_photo(text), public.show_photo(boolean), public.remove_photo()
  from public, anon;
grant execute on function public.set_photo(text), public.show_photo(boolean), public.remove_photo()
  to authenticated;

-- Staff take a photo down (PLAN D46, D92), through the service role, audited before it runs.
create function public.admin_remove_photo(p_user uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles set photo_key = null, photo_shown = false
  where id = p_user and photo_key is not null;
  return found;
end;
$$;
revoke execute on function public.admin_remove_photo(uuid) from public, anon, authenticated;
grant execute on function public.admin_remove_photo(uuid) to service_role;

-- What R2 keeps of an account's photos follows its row: the room is told to delete every one but
-- the newest when the key changes, and all of them when the account is deleted. The call goes
-- through pg_net after the transaction, as a world's purge does.
create function private.purge_photos(p_user uuid, p_keep text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  room_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'realtime_url');
  secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'room_refresh_secret');
begin
  if room_url is null or secret is null then
    return;
  end if;
  perform net.http_post(
    url := room_url || '/account/' || p_user || '/photos',
    headers := jsonb_build_object('x-refresh-secret', secret),
    body := jsonb_build_object('keep', p_keep)
  );
end;
$$;
revoke execute on function private.purge_photos(uuid, text) from public;

create function private.purge_photos_of_profile()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.photo_key is not null then perform private.purge_photos(old.id, null); end if;
    return null;
  end if;
  perform private.purge_photos(new.id, new.photo_key);
  return null;
end;
$$;
revoke execute on function private.purge_photos_of_profile() from public;

create trigger purge_photos_on_change
  after update of photo_key on public.profiles
  for each row when (old.photo_key is distinct from new.photo_key)
  execute function private.purge_photos_of_profile();
create trigger purge_photos_on_delete
  after delete on public.profiles
  for each row execute function private.purge_photos_of_profile();

-- The admin area shows each account's photo, shown or not, for staff to take one down.
create or replace function public.admin_accounts(p_query text, p_limit integer, p_offset integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with found as (
    select u.id, u.email::text as email, p.display_name::text as display_name, p.username, u.created_at,
           p.last_seen_at, p.suspended_at, p.photo_key
    from auth.users u
    left join public.profiles p on p.id = u.id
    where btrim(p_query) = ''
       or u.id::text = lower(btrim(p_query))
       or u.email ilike '%' || btrim(p_query) || '%'
       or p.display_name ilike '%' || btrim(p_query) || '%'
       or p.username like '%' || lower(ltrim(btrim(p_query), '@')) || '%'
  )
  select jsonb_build_object(
    'total', (select count(*) from found),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id,
        'email', f.email,
        'displayName', f.display_name,
        'username', f.username,
        'createdAt', f.created_at,
        'lastSeenAt', f.last_seen_at,
        'suspendedAt', f.suspended_at,
        'photo', f.photo_key
      ) order by f.created_at desc, f.id)
      from (
        select * from found order by created_at desc, id
        limit private.page_limit(p_limit) offset greatest(p_offset, 0)
      ) f
    ), '[]'::jsonb)
  );
$$;

-- And the account's page.
create or replace function public.admin_account(p_user uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', u.id,
    'email', u.email,
    'displayName', p.display_name,
    'username', p.username,
    'photo', p.photo_key,
    'createdAt', u.created_at,
    'lastSignInAt', u.last_sign_in_at,
    'lastSeenAt', p.last_seen_at,
    'suspendedAt', p.suspended_at,
    'secondFactor', exists (
      select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'
    ),
    'karma', (select coalesce(sum(c.votes), 0) from private.gallery_cards c where c.owner_id = u.id),
    'worldCount', (select count(*) from public.worlds w where w.owner_id = u.id),
    'trashCount', (select count(*) from public.worlds w where w.owner_id = u.id and w.deleted_at is not null),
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
