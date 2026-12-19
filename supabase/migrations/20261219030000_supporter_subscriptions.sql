-- Supporter by subscription (PLAN D87, D99; DATA_MODEL §5). Stripe's webhook, through the service
-- role, writes each subscription as one purchase row of its account, named by the subscription's
-- id: running from its start, with an end once the subscription is set to end or has ended. Each
-- account's Stripe customer is kept, so its next checkout and the customer portal find it. An
-- account whose subscription still renews is not deleted, by its owner or an admin, until the
-- subscription is cancelled, so no one is charged for an account that is gone.

create table public.billing_customers (
  user_id uuid primary key references public.profiles on delete cascade,
  customer_id text not null unique,
  created_at timestamptz not null default now()
);
alter table public.billing_customers enable row level security;
revoke all on table public.billing_customers from anon, authenticated;

-- A subscription's row is told from a founder lifetime's, which never renewed, by Stripe's prefix.
create function private.is_subscription(p_source text, p_ref text) returns boolean
language sql immutable set search_path = ''
as $$ select p_source = 'purchase' and p_ref like 'sub\_%' $$;
revoke execute on function private.is_subscription(text, text) from public;

-- Whether the account holds a subscription that renews: one with no end set.
create function private.renews(p_user uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.entitlements e
    where e.user_id = p_user and private.is_subscription(e.source, e.source_ref) and e.ends_at is null
  );
$$;
revoke execute on function private.renews(uuid) from public;

-- Billing as the app's server needs it for the account signed in: its Stripe customer, if any, and
-- whether a subscription runs now, so a second is not sold beside it.
create function public.my_billing()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  if caller is null or not private.second_factor_satisfied() then
    raise exception 'sign in to read billing' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'customer', (select c.customer_id from public.billing_customers c where c.user_id = caller),
    'subscribed', exists (
      select 1 from public.entitlements e
      where e.user_id = caller and private.is_subscription(e.source, e.source_ref)
        and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())
    )
  );
end;
$$;
revoke execute on function public.my_billing() from public, anon;
grant execute on function public.my_billing() to authenticated;

-- A subscription as Stripe holds it now, written over what was recorded of it: 'recorded', or
-- 'no_account' where the account was deleted in between. Stripe sends an event again until it is
-- answered and the webhook reads the subscription afresh for each, so writing one twice, or an
-- older state after a newer, leaves the newest.
create function public.record_subscription(
  p_user uuid, p_customer text, p_subscription text, p_starts timestamptz, p_ends timestamptz
)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    return 'no_account';
  end if;
  if p_subscription not like 'sub\_%' then
    raise exception 'not a subscription id' using errcode = 'check_violation';
  end if;
  insert into public.billing_customers (user_id, customer_id) values (p_user, p_customer)
  on conflict (user_id) do update set customer_id = excluded.customer_id;
  insert into public.entitlements (user_id, source, source_ref, tier, starts_at, ends_at)
  values (p_user, 'purchase', p_subscription, 'supporter', p_starts, p_ends)
  on conflict (user_id, source, source_ref)
    do update set starts_at = excluded.starts_at, ends_at = excluded.ends_at;
  return 'recorded';
end;
$$;
revoke execute on function public.record_subscription(uuid, text, text, timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function public.record_subscription(uuid, text, text, timestamptz, timestamptz)
  to service_role;

create or replace function public.delete_my_account()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  if caller is null or not private.second_factor_satisfied() then
    raise exception 'sign in to delete your account' using errcode = 'insufficient_privilege';
  end if;
  if private.renews(caller) then
    raise exception 'cancel the subscription before deleting the account'
      using errcode = 'check_violation', hint = 'subscribed';
  end if;
  delete from public.worlds where owner_id = caller;
  delete from auth.users where id = caller;
end;
$$;

create or replace function public.admin_delete_account(p_user uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if private.renews(p_user) then
    raise exception 'cancel the subscription before deleting the account'
      using errcode = 'check_violation', hint = 'subscribed';
  end if;
  delete from public.worlds where owner_id = p_user;
  delete from auth.users where id = p_user;
end;
$$;
