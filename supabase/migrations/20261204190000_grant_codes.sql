-- Grant codes (PLAN D88; DATA_MODEL §5). An admin makes them in batches, audited: each is single
-- use, gives a tier for some days or for good, and may expire unredeemed. Someone signed in
-- redeems one in account settings or by its /redeem link, which claims the code and writes the
-- entitlement row ('promo') in one step, after the app's server has held attempts to its limits by
-- account and by address. A code is an optional readable prefix and a random part, typed with or
-- without its dashes and in any case. Discount codes are Stripe's own, typed at its checkout.

-- A code as it is compared: its letters and digits alone, in upper case.
create function private.normalized_code(p_code text) returns text
language sql immutable parallel safe set search_path = ''
as $$ select regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g') $$;

create table public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  -- As shown: the batch's prefix, if any, and the random part in groups, joined by dashes.
  code text not null,
  tier text not null check (tier in ('regular', 'ultimate')),
  -- How long the tier lasts from redeeming; null for good.
  days integer check (days is null or days > 0),
  -- After it the code no longer redeems; null for never.
  expires_at timestamptz,
  -- What the batch is for: testers, a school.
  batch text not null,
  redeemed_by uuid references public.profiles on delete set null,
  redeemed_at timestamptz,
  -- An admin's id, from config: no reference, so an admin may leave.
  created_by uuid not null,
  created_at timestamptz not null default now()
);
create unique index promo_codes_normalized_idx on public.promo_codes (private.normalized_code(code));
create index promo_codes_batch_idx on public.promo_codes (batch);
create index promo_codes_redeemed_by_idx on public.promo_codes (redeemed_by);
alter table public.promo_codes enable row level security;
revoke all on table public.promo_codes from anon, authenticated;

-- The random part's letters and digits: none that is read for another (0 and O, 1, I and L).
create function private.code_alphabet() returns text
language sql immutable parallel safe set search_path = ''
as $$ select 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' $$;

-- How long the random part is, at least 10 (PLAN D88), and the groups it is shown in.
create function private.code_random_length() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 12 $$;

create function private.code_group_length() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 4 $$;

-- The most codes one batch makes.
create function private.codes_per_batch_max() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 1000 $$;

-- A new code: the prefix, if any, and a random part drawn from the alphabet, shown in groups.
create function private.new_code(p_prefix text) returns text
language plpgsql volatile set search_path = ''
as $$
declare
  alphabet text := private.code_alphabet();
  length integer := private.code_random_length();
  bytes bytea := extensions.gen_random_bytes(length);
  part text := '';
begin
  for i in 0 .. length - 1 loop
    part := part || substr(alphabet, 1 + get_byte(bytes, i) % char_length(alphabet), 1);
  end loop;
  part := regexp_replace(part, '(.{' || private.code_group_length() || '})(?!$)', '\1-', 'g');
  return concat_ws('-', nullif(private.normalized_code(p_prefix), ''), part);
end;
$$;
revoke execute on function private.new_code(text) from public;

-- An admin makes a batch of codes; the codes made.
create function public.admin_make_codes(
  p_admin uuid, p_batch text, p_prefix text, p_tier text, p_days integer, p_expires_at timestamptz, p_count integer
)
returns setof text
language plpgsql security definer set search_path = ''
as $$
declare
  made text;
begin
  if p_count is null or p_count < 1 or p_count > private.codes_per_batch_max() then
    raise exception 'a batch makes 1 to % codes', private.codes_per_batch_max() using errcode = 'check_violation';
  end if;
  for i in 1 .. p_count loop
    loop
      begin
        insert into public.promo_codes (code, tier, days, expires_at, batch, created_by)
        values (private.new_code(p_prefix), p_tier, p_days, p_expires_at, btrim(p_batch), p_admin)
        returning code into made;
        exit;
      exception when unique_violation then
        -- A random part drawn twice: draw another.
      end;
    end loop;
    return next made;
  end loop;
end;
$$;

-- The batches made, the newest first, each with how many of its codes are redeemed.
create function public.admin_code_batches()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(b order by b ->> 'madeAt' desc), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'batch', c.batch,
      'tier', min(c.tier),
      'days', min(c.days),
      'expiresAt', min(c.expires_at),
      'made', count(*),
      'redeemed', count(c.redeemed_at),
      'madeAt', min(c.created_at)
    ) as b
    from public.promo_codes c
    group by c.batch
  ) batches;
$$;

-- A batch's codes, as made, and whether each is redeemed: what an admin hands out.
create function public.admin_batch_codes(p_batch text)
returns table (code text, redeemed_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select c.code, c.redeemed_at from public.promo_codes c where c.batch = p_batch order by c.created_at, c.code;
$$;

-- Someone signed in redeems a code: claimed in the step that checks it, so it redeems once, and
-- the tier written as the account's entitlement, for the code's days from now or for good.
create function public.redeem_code(p_code text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  claimed record;
  ends timestamptz;
begin
  if caller is null or not private.second_factor_satisfied() then
    raise exception 'sign in to redeem a code' using errcode = 'insufficient_privilege';
  end if;
  update public.promo_codes c set redeemed_by = caller, redeemed_at = now()
  where private.normalized_code(c.code) = private.normalized_code(p_code)
    and c.redeemed_at is null and (c.expires_at is null or c.expires_at > now())
  returning c.id, c.tier, c.days into claimed;
  if not found then
    raise exception 'that code redeems nothing' using errcode = 'no_data_found';
  end if;
  ends := case when claimed.days is null then null else now() + make_interval(days => claimed.days) end;
  insert into public.entitlements (user_id, source, source_ref, tier, ends_at)
  values (caller, 'promo', claimed.id::text, claimed.tier, ends);
  return jsonb_build_object('tier', claimed.tier, 'endsAt', ends);
end;
$$;

revoke execute on function public.redeem_code(text) from public, anon;
grant execute on function public.redeem_code(text) to authenticated;
revoke execute on function
  public.admin_make_codes(uuid, text, text, text, integer, timestamptz, integer),
  public.admin_code_batches(), public.admin_batch_codes(text)
  from public, anon, authenticated;
grant execute on function
  public.admin_make_codes(uuid, text, text, text, integer, timestamptz, integer),
  public.admin_code_batches(), public.admin_batch_codes(text)
  to service_role;
