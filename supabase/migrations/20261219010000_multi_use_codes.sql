-- Codes that redeem more than once, and deleting a batch (PLAN D88, 2026-12-19). A code is made
-- for a number of uses, one by default: a single link may give Supporter to as many accounts as
-- that, each once, and each redemption counts one off. Who redeemed a code and when is the
-- entitlement row it wrote (source 'promo', source_ref the code's id), unique for each account
-- and code; `redeemed_by` and `redeemed_at` are no longer written, and go with
-- supabase/later/drop_replaced_columns.sql. Deleting a batch deletes its codes never redeemed and
-- ends the rest at once, so nothing in it redeems again while what was redeemed stays listed.

alter table public.promo_codes
  add column max_uses integer not null default 1,
  add column uses integer not null default 0;
update public.promo_codes set uses = 1 where redeemed_at is not null;
alter table public.promo_codes
  add constraint promo_codes_max_uses_check check (max_uses >= 1),
  add constraint promo_codes_uses_check check (uses between 0 and max_uses);

-- The most uses one code is made for.
create function private.code_uses_max() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 100000 $$;

drop function public.admin_make_codes(uuid, text, text, text, integer, timestamptz, integer);
drop function public.admin_code_batches();
drop function public.admin_batch_codes(text);

-- An admin makes a batch of codes, each for its number of uses; the codes made.
create function public.admin_make_codes(
  p_admin uuid, p_batch text, p_prefix text, p_tier text, p_days integer, p_expires_at timestamptz,
  p_count integer, p_uses integer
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
  if p_uses is null or p_uses < 1 or p_uses > private.code_uses_max() then
    raise exception 'a code is made for 1 to % uses', private.code_uses_max() using errcode = 'check_violation';
  end if;
  for i in 1 .. p_count loop
    loop
      begin
        insert into public.promo_codes (code, tier, days, expires_at, batch, max_uses, created_by)
        values (private.new_code(p_prefix), p_tier, p_days, p_expires_at, btrim(p_batch), p_uses, p_admin)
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

-- The batches made, the newest first, a page at a time: how many codes each made, the uses each
-- code was made for, and how many of all its uses are redeemed.
create or replace function public.admin_batches(p_limit integer, p_offset integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with batches as (
    select c.batch, min(c.tier) as tier, min(c.days) as days, min(c.expires_at) as expires_at,
           count(*) as made, max(c.max_uses) as uses_each, sum(c.max_uses) as uses,
           sum(c.uses) as redeemed, min(c.created_at) as made_at
    from public.promo_codes c
    group by c.batch
  )
  select jsonb_build_object(
    'total', (select count(*) from batches),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'batch', b.batch,
        'tier', b.tier,
        'days', b.days,
        'expiresAt', b.expires_at,
        'made', b.made,
        'usesEach', b.uses_each,
        'uses', b.uses,
        'redeemed', b.redeemed,
        'madeAt', b.made_at
      ) order by b.made_at desc, b.batch)
      from (
        select * from batches order by made_at desc, batch
        limit private.page_limit(p_limit) offset greatest(p_offset, 0)
      ) b
    ), '[]'::jsonb)
  );
$$;

-- A batch's codes, as made: how often each was redeemed, of its uses, and whether it still redeems.
create function public.admin_batch_codes(p_batch text)
returns table (code text, uses integer, max_uses integer, redeemable boolean)
language sql stable security definer set search_path = ''
as $$
  select c.code, c.uses, c.max_uses,
         c.uses < c.max_uses and (c.expires_at is null or c.expires_at > now())
  from public.promo_codes c
  where c.batch = p_batch
  order by c.created_at, c.code;
$$;

-- An admin deletes a batch: its codes never redeemed are deleted, and the rest end now. How many
-- of each.
create function public.admin_delete_codes(p_batch text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  deleted integer;
  ended integer;
begin
  -- Held until the end, so a redemption under way counts before the codes are sorted, or not at all.
  perform 1 from public.promo_codes c where c.batch = p_batch for update;
  delete from public.promo_codes c where c.batch = p_batch and c.uses = 0;
  get diagnostics deleted = row_count;
  update public.promo_codes c set expires_at = now()
  where c.batch = p_batch and c.uses < c.max_uses and (c.expires_at is null or c.expires_at > now());
  get diagnostics ended = row_count;
  return jsonb_build_object('deleted', deleted, 'ended', ended);
end;
$$;

-- Someone signed in redeems a code: one of its uses claimed under the code's lock, so it never
-- redeems more often than it was made for, and the tier written as the account's entitlement, for
-- the code's days from now or for good. An account that already redeemed the code is refused by
-- the entitlements' unique row for it, which undoes the claim.
create or replace function public.redeem_code(p_code text)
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
  update public.promo_codes c set uses = c.uses + 1
  where private.normalized_code(c.code) = private.normalized_code(p_code)
    and c.uses < c.max_uses and (c.expires_at is null or c.expires_at > now())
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

revoke execute on function
  public.admin_make_codes(uuid, text, text, text, integer, timestamptz, integer, integer),
  public.admin_batch_codes(text), public.admin_delete_codes(text)
  from public, anon, authenticated;
grant execute on function
  public.admin_make_codes(uuid, text, text, text, integer, timestamptz, integer, integer),
  public.admin_batch_codes(text), public.admin_delete_codes(text)
  to service_role;
