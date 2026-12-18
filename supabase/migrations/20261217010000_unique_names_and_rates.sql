-- Usernames and rate limits (PLAN D125). Every account has a unique username beside its display
-- name, which stays free and may repeat: lower-case letters, digits and underscores, so it reads
-- one way only, with the reserved words refused as in display names (D91). An account is given one
-- at sign-up from what its sign-in provider calls it, else its name, else its email before the @,
-- numbered where that is taken, and may change it. A person changes their name and username a few
-- times a day at most, and an account makes a few dozen worlds an hour at most: enough for anyone
-- at work, too few to churn names or fill the database.

create function private.username_min_length() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 3 $$;

create function private.username_max_length() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 30 $$;

-- Text in lower case with its accents dropped: how both the reserved words and usernames read it.
create function private.unaccented_lower(p_text text) returns text
language sql immutable parallel safe set search_path = ''
as $$ select regexp_replace(normalize(lower(p_text), NFKD), '[̀-ͯ]', '', 'g') $$;

create or replace function private.folded_letters(p_text text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select replace(replace(
    translate(
      private.unaccented_lower(p_text),
      '0134578@$|!аеорсхуікмнтвѕјԁӏαοικντρμ',
      'oieastbasiiaeopcxyikmhtbsjdiaoiknvtpm'
    ),
    'l', 'i'), 'rn', 'm');
$$;

-- Words kept from usernames beyond the reserved words of names: ones that would read as the
-- product speaking, or as a mention of more than one person.
create function private.reserved_username(p_username text) returns boolean
language sql immutable parallel safe set search_path = ''
as $$
  select private.reserved_name(p_username)
      or p_username = any (array[
        'support', 'help', 'official', 'system', 'root', 'null', 'undefined', 'anonymous',
        'everyone', 'here', 'unnamed'
      ]);
$$;

-- Text as a username reads it: accents dropped, lower case, each run of anything else one
-- underscore, none at either end, cut to fit.
create function private.username_from(p_text text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select left(
    btrim(regexp_replace(
      private.unaccented_lower(coalesce(p_text, '')),
      '[^a-z0-9]+', '_', 'g'
    ), '_'),
    private.username_max_length()
  );
$$;

-- A username no account has, from the first of what is given that reads as one (a name in another
-- script reads as nothing, so the email after it is taken): as it reads, else numbered from 2 to 9,
-- else with four random digits, and eight once four have missed often enough to say the base is
-- crowded, each cut so its number fits.
create function private.free_username(variadic p_given text[]) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  base text := 'mapmaker';
  given text;
  candidate text;
  tries integer := 1;
  digits integer;
  numbered constant integer := 9;
  random_tries constant integer := 20;
  few_digits constant integer := 4;
  more_digits constant integer := 8;
begin
  foreach given in array p_given loop
    candidate := private.username_from(given);
    if char_length(candidate) >= private.username_min_length() and not private.reserved_username(candidate) then
      base := candidate;
      exit;
    end if;
  end loop;
  loop
    digits := case when tries <= numbered + random_tries then few_digits else more_digits end;
    candidate := case
      when tries = 1 then base
      when tries <= numbered then left(base, private.username_max_length() - char_length(tries::text)) || tries
      else left(base, private.username_max_length() - digits)
        || lpad(floor(random() * 10 ^ digits)::bigint::text, digits, '0')
    end;
    exit when not private.reserved_username(candidate)
      and not exists (select 1 from public.profiles p where p.username = candidate);
    tries := tries + 1;
  end loop;
  return candidate;
end;
$$;
revoke execute on function private.free_username(text[]) from public;

alter table public.profiles add column username text constraint profiles_username_key unique;

-- Accounts made before the rule, oldest first, so the first to have a name keeps it unnumbered.
do $$
declare
  account record;
begin
  for account in
    select p.id, u.raw_user_meta_data as meta, p.display_name, split_part(u.email, '@', 1) as email_name
    from public.profiles p left join auth.users u on u.id = p.id
    order by p.created_at, p.id
  loop
    update public.profiles
    set username = private.free_username(
      account.meta ->> 'user_name', account.meta ->> 'preferred_username', account.display_name, account.email_name
    )
    where id = account.id;
  end loop;
end;
$$;

alter table public.profiles
  alter column username set not null,
  add constraint profiles_username_format check (
    username ~ '^[a-z0-9_]+$'
    and char_length(username) between private.username_min_length() and private.username_max_length()
  );

grant update (username) on table public.profiles to authenticated;

-- The reserved words held to the username as to the display name, by the one trigger. A username
-- is given at sign-up by `free_username`, never a reserved one, so only a change is refused.
create or replace function private.hold_reserved_name()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if private.reserved_name(new.display_name) then
    if tg_op = 'INSERT' then
      new.display_name := null;
    else
      raise exception 'that name uses a reserved word' using errcode = 'check_violation', hint = 'reserved';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.username <> old.username and private.reserved_username(new.username) then
    raise exception 'that username uses a reserved word' using errcode = 'check_violation', hint = 'reserved';
  end if;
  return new;
end;
$$;

drop trigger hold_reserved_name on public.profiles;
create trigger hold_reserved_name
  before insert or update of display_name, username on public.profiles
  for each row execute function private.hold_reserved_name();

-- Given a username at sign-up. Two sign-ups given one at once both find it free; the second is
-- refused by the index and given another.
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
      insert into public.profiles (id, display_name, avatar_url, username)
      values (
        new.id,
        nullif(left(btrim(given), private.display_name_max_length()), ''),
        coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture'),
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

create function private.name_changes_per_day() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 5 $$;

-- How often an account has done something in the current window of its limit, one row for each
-- account and kind, as invites by email are counted. A count in a window past is begun again.
create table private.rate_counts (
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null,
  window_start timestamptz not null,
  count integer not null,
  primary key (user_id, kind)
);

-- Counts one more of a kind in the window that began at the given time, refused past the limit,
-- the refusal's hint naming the kind.
create function private.count_toward(p_user uuid, p_kind text, p_window_start timestamptz, p_limit integer)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  counted integer;
begin
  insert into private.rate_counts as c (user_id, kind, window_start, count)
  values (p_user, p_kind, p_window_start, 1)
  on conflict (user_id, kind) do update
  set count = case when c.window_start = excluded.window_start then c.count + 1 else 1 end,
      window_start = excluded.window_start
  returning c.count into counted;
  if counted > p_limit then
    raise exception 'this account has reached its limit of % for now', p_kind
      using errcode = 'program_limit_exceeded', hint = p_kind;
  end if;
end;
$$;
revoke execute on function private.count_toward(uuid, text, timestamptz, integer) from public;

-- A change to the display name, the username or both at once, counted by the UTC day. Only a
-- person's own changes count: an admin clearing a name, or a migration, is not theirs. A change
-- refused later in its statement, a taken username included, takes its count back with it.
create function private.limit_name_changes()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (new.display_name is not distinct from old.display_name and new.username = old.username)
     or (select auth.uid()) is distinct from new.id then
    return new;
  end if;
  perform private.count_toward(new.id, 'nameChanges', date_trunc('day', now(), 'UTC'), private.name_changes_per_day());
  return new;
end;
$$;
revoke execute on function private.limit_name_changes() from public;

create trigger limit_name_changes
  before update of display_name, username on public.profiles
  for each row execute function private.limit_name_changes();

-- The people in a world, each with their username, so two of one name are told apart.
drop function public.world_people(uuid);
create function public.world_people(p_world_id uuid)
returns table (
  user_id uuid,
  role public.world_role,
  display_name text,
  username text,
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
    select m.user_id, m.role, p.display_name::text, p.username,
           case when p.avatar_hidden then null else p.avatar_url end, p.avatar_hidden
    from public.world_members m
    join public.profiles p on p.id = m.user_id
    where m.world_id = p_world_id
    order by m.role, m.created_at;
end;
$$;
revoke execute on function public.world_people(uuid) from public, anon;
grant execute on function public.world_people(uuid) to authenticated;

-- The admin area finds an account by its username too, written with its @ or without, and shows it.
create or replace function public.admin_accounts(p_query text, p_limit integer, p_offset integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with found as (
    select u.id, u.email::text as email, p.display_name::text as display_name, p.username, u.created_at,
           p.last_seen_at, p.suspended_at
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
        'founder', private.holds_founder(f.id)
      ) order by f.created_at desc, f.id)
      from (
        select * from found order by created_at desc, id
        limit private.page_limit(p_limit) offset greatest(p_offset, 0)
      ) f
    ), '[]'::jsonb)
  );
$$;

create or replace function public.admin_account(p_user uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', u.id,
    'email', u.email,
    'displayName', p.display_name,
    'username', p.username,
    'createdAt', u.created_at,
    'lastSignInAt', u.last_sign_in_at,
    'lastSeenAt', p.last_seen_at,
    'suspendedAt', p.suspended_at,
    'secondFactor', exists (
      select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'
    ),
    'founder', private.holds_founder(u.id),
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

-- Invites by email counted with the other rates, their refusal naming its limit in its hint as the
-- others do. Today's counts carry over; `email_invite_sends` is no longer written, and goes in a
-- later migration (additive first).
insert into private.rate_counts (user_id, kind, window_start, count)
select s.user_id, 'emailInvites', s.sent_on::timestamp at time zone 'UTC', s.count
from public.email_invite_sends s
where s.sent_on = (now() at time zone 'utc')::date;

create or replace function public.invite_by_email(p_world_id uuid, p_email text, p_role public.world_role)
returns table (token text, world_name text, inviter_name text)
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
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
  if p_role = 'editor' then
    perform private.refuse_past_editor_limit(
      p_world_id,
      (select count(*)::integer from public.world_email_invites i
       where i.world_id = p_world_id and i.role = 'editor' and i.email <> address)
    );
  end if;
  perform private.count_toward(caller, 'emailInvites', date_trunc('day', now(), 'UTC'), private.email_invites_per_day());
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

create function private.new_worlds_per_hour() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 20 $$;


-- Makes a world under the id the browser gave it, refused past a limit, and past the hour's where
-- the world is new to the account rather than a guest's brought in. Counted as they are made, so a
-- world deleted for good still counts; a guest's claimed at sign-up is neither counted nor refused. The same id again is the same
-- world, and nothing happens.
drop function private.add_world(uuid, text, integer);
create function private.add_world(p_id uuid, p_name text, p_limit integer, p_rated boolean)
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
  if p_rated then
    perform private.count_toward(caller, 'newWorlds', date_trunc('hour', now(), 'UTC'), private.new_worlds_per_hour());
  end if;
  insert into public.worlds (id, owner_id, name) values (p_id, caller, btrim(p_name));
  insert into public.world_members (world_id, user_id, role) values (p_id, caller, 'owner');
end;
$$;
revoke execute on function private.add_world(uuid, text, integer, boolean) from public;

create or replace function public.create_world(p_id uuid, p_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.add_world(p_id, p_name, private.quota_of((select auth.uid()), 'maxWorlds'), true);
end;
$$;

create or replace function public.claim_world(p_id uuid, p_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.add_world(p_id, p_name, private.fair_use_worlds((select auth.uid())), false);
end;
$$;
