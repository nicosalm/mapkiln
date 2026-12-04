-- A public world's card (PLAN D101): its picture, drawn on the server from its document, so the
-- gallery and every link preview show only what the world draws. Postgres keeps which cards are
-- out of date and asks the realtime Worker to draw each, as a world goes public and every few
-- minutes after it changes. The Worker has Browser Run open the app's render page with a token
-- that opens the world to view and lets that page keep one card of it, through the app, which
-- stores it in R2 under when it was asked for.

alter table public.worlds
  -- When the card shown was asked for: the world as it stood then. A change after it leaves the
  -- card out of date.
  add column card_drawn_at timestamptz,
  -- When a card was last asked for, so one that failed to draw is asked for again only later.
  add column card_asked_at timestamptz;

create table public.card_tokens (
  token text primary key,
  world_id uuid not null references public.worlds on delete cascade,
  asked_at timestamptz not null,
  expires_at timestamptz not null
);
create index card_tokens_world_id_idx on public.card_tokens (world_id);
alter table public.card_tokens enable row level security;
revoke all on table public.card_tokens from anon, authenticated;

-- How long the render page has to open the world and keep its card.
create function private.card_token_minutes() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 10 $$;

-- How long a card asked for and never kept waits before it is asked for again.
create function private.card_retry_interval() returns interval
language sql immutable parallel safe set search_path = ''
as $$ select interval '1 hour' $$;

-- The most cards asked for at once, every few minutes.
create function private.cards_per_run() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 5 $$;

-- How long the Worker may take to draw one, start to end.
create function private.card_draw_timeout_ms() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 120000 $$;

-- Asks the realtime Worker to draw a world's card, with a token for the render page.
create function private.ask_for_card(p_world_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  room_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'realtime_url');
  secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'room_refresh_secret');
  fresh text := private.new_token();
begin
  if room_url is null or secret is null then
    return;
  end if;
  delete from public.card_tokens where expires_at <= now();
  insert into public.card_tokens (token, world_id, asked_at, expires_at)
  values (fresh, p_world_id, now(), now() + make_interval(mins => private.card_token_minutes()));
  update public.worlds set card_asked_at = now() where id = p_world_id;
  perform net.http_post(
    url := room_url || '/world/' || p_world_id || '/card',
    headers := jsonb_build_object('x-refresh-secret', secret),
    body := jsonb_build_object('token', fresh),
    timeout_milliseconds := private.card_draw_timeout_ms()
  );
end;
$$;
revoke execute on function private.ask_for_card(uuid) from public;

-- The public worlds whose cards are out of date, a few at a time: those changed since their card
-- was last asked for, and those asked for long enough ago that the draw must have failed.
create function private.ask_for_cards()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.ask_for_card(w.id)
  from (
    select w.id
    from public.worlds w
    where w.visibility <> 'private' and w.deleted_at is null
      and (w.card_drawn_at is null or w.card_drawn_at < w.updated_at)
      and (w.card_asked_at is null
           or w.card_asked_at < greatest(w.updated_at, now() - private.card_retry_interval()))
    order by w.updated_at
    limit private.cards_per_run()
  ) w;
end;
$$;
revoke execute on function private.ask_for_cards() from public;
select cron.schedule('ask-for-cards', '*/10 * * * *', 'select private.ask_for_cards()');

-- A world going public is drawn at once, unless its card is of the world as it stands.
create function private.ask_for_card_when_public()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.deleted_at is null and (new.card_drawn_at is null or new.card_drawn_at < new.updated_at) then
    perform private.ask_for_card(new.id);
  end if;
  return null;
end;
$$;
revoke execute on function private.ask_for_card_when_public() from public;
create trigger ask_for_card
  after update of visibility on public.worlds
  for each row when (old.visibility = 'private' and new.visibility <> 'private')
  execute function private.ask_for_card_when_public();

-- The card a token asks for, while it lasts and the world is public: the page's card is stored
-- under when it was asked for before the token is spent keeping it.
create function public.card_asked(p_token text)
returns table (world_id uuid, asked_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select t.world_id, t.asked_at
  from public.card_tokens t
  join public.worlds w on w.id = t.world_id
  where t.token = p_token and t.expires_at > now() and w.visibility <> 'private' and w.deleted_at is null;
$$;

-- The render page keeps the card it drew: once for each token, while the world is public, and
-- only if no card of a later state was kept meanwhile. Gives the world, when its card was asked
-- for, and when the card it replaces was, for the app to store the one and remove the other.
create function public.keep_card(p_token text)
returns table (world_id uuid, drawn_at timestamptz, replaced_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  asked record;
  replaced timestamptz;
begin
  delete from public.card_tokens t
  where t.token = p_token and t.expires_at > now()
  returning t.world_id, t.asked_at into asked;
  if not found then
    raise exception 'that token keeps no card' using errcode = 'insufficient_privilege';
  end if;
  select w.card_drawn_at into replaced from public.worlds w where w.id = asked.world_id for update;
  update public.worlds w set card_drawn_at = asked.asked_at
  where w.id = asked.world_id and w.visibility <> 'private' and w.deleted_at is null
    and (w.card_drawn_at is null or w.card_drawn_at < asked.asked_at);
  if not found then
    raise exception 'that world takes no card now' using errcode = 'no_data_found';
  end if;
  return query select asked.world_id, asked.asked_at, replaced;
end;
$$;

-- When a public world's card was drawn, for anyone shown it; none for a world not public.
create function public.public_card(p_world_id uuid)
returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select w.card_drawn_at from public.worlds w
  where w.id = p_world_id and w.visibility <> 'private' and w.deleted_at is null;
$$;

-- The world a link opens to view: its public link while it is shared, an admin's token while it
-- lasts, whatever the world's sharing, the world's own id while it is in the gallery, or a card's
-- token while it lasts and the world is public.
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
  where c.id = private.as_uuid(p_token)
  union all
  select w.id, w.name::text
  from public.card_tokens t
  join public.worlds w on w.id = t.world_id
  where t.token = p_token and t.expires_at > now() and w.visibility <> 'private' and w.deleted_at is null;
$$;

-- The gallery's cards, now with when each card was drawn, for the address of its picture.
create or replace view private.gallery_cards as
  select w.id, w.name::text as name, w.description::text as description, w.listed_at,
         w.vote_count as votes, w.owner_id, p.display_name::text as owner_name,
         exists (
           select 1 from public.entitlements e
           where e.user_id = w.owner_id and e.product = private.founder_product()
             and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())
         ) as founder,
         w.card_drawn_at
  from public.worlds w
  join public.profiles p on p.id = w.owner_id
  where w.visibility = 'listed' and w.deleted_at is null and p.suspended_at is null;

drop function public.gallery(text, integer, integer);
drop function public.gallery_card(uuid);
drop function private.gallery_rows(uuid);

create function private.gallery_rows(p_caller uuid)
returns table (
  id uuid, name text, description text, listed_at timestamptz, votes integer,
  owner_id uuid, owner_name text, founder boolean, voted boolean, member boolean,
  card_drawn_at timestamptz
)
language sql stable set search_path = ''
as $$
  select c.id, c.name, c.description, c.listed_at, c.votes, c.owner_id, c.owner_name, c.founder,
         exists (select 1 from public.world_votes v where v.world_id = c.id and v.user_id = p_caller),
         exists (select 1 from public.world_members m where m.world_id = c.id and m.user_id = p_caller),
         c.card_drawn_at
  from private.gallery_cards c;
$$;
revoke execute on function private.gallery_rows(uuid) from public;

create function public.gallery(p_order text, p_limit integer, p_offset integer)
returns table (
  id uuid, name text, description text, listed_at timestamptz, votes integer,
  owner_id uuid, owner_name text, founder boolean, voted boolean, member boolean,
  card_drawn_at timestamptz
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

create function public.gallery_card(p_world_id uuid)
returns table (
  id uuid, name text, description text, listed_at timestamptz, votes integer,
  owner_id uuid, owner_name text, founder boolean, voted boolean, member boolean,
  card_drawn_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select r.* from private.gallery_rows((select auth.uid())) r where r.id = p_world_id;
$$;

revoke execute on function
  public.gallery(text, integer, integer), public.gallery_card(uuid),
  public.card_asked(text), public.keep_card(text), public.public_card(uuid)
  from public;
grant execute on function
  public.gallery(text, integer, integer), public.gallery_card(uuid),
  public.card_asked(text), public.keep_card(text), public.public_card(uuid)
  to anon, authenticated;
