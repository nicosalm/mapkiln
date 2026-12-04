-- The founder lifetime's checkout (PLAN D87; DATA_MODEL §5). The offer is open while fewer than
-- its places are sold and before the day it closes, if one is set in config (`founderSalesEnd`,
-- the launch's date and three months). Stripe's webhook, through the service role, records a paid
-- checkout as the founder lifetime, once, and ends it when the payment is refunded or disputed,
-- so its place returns while the offer runs.

-- The payment a purchase was made with: a refund or a dispute names it, not the checkout.
alter table public.entitlements add column payment_ref text;
create unique index entitlements_payment_ref_idx on public.entitlements (payment_ref)
  where payment_ref is not null;

-- When the founder offer closes, if config says.
create function private.founder_sales_end() returns timestamptz
language sql stable set search_path = ''
as $$ select (c.config ->> 'founderSalesEnd')::timestamptz from public.entitlement_config c $$;
revoke execute on function private.founder_sales_end() from public;

-- The offer as anyone may see it: its places, how many are sold, when it closes, and whether it is
-- open now.
create function public.founder_offer()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'places', private.founder_places(),
    'sold', private.founders_sold(),
    'closesAt', private.founder_sales_end(),
    'open', private.founders_sold() < private.founder_places()
            and coalesce(now() < private.founder_sales_end(), true)
  );
$$;
revoke execute on function public.founder_offer() from public;
grant execute on function public.founder_offer() to anon, authenticated;

-- A paid checkout recorded as the founder lifetime: 'recorded', 'already' where this checkout was
-- recorded before (Stripe sends an event again until it is answered), or 'no_account' where the
-- account was deleted in between, for staff to refund.
create function public.record_founder_purchase(p_user uuid, p_session text, p_payment text)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    return 'no_account';
  end if;
  insert into public.entitlements (user_id, source, source_ref, payment_ref, product, tier)
  values (p_user, 'purchase', p_session, p_payment, private.founder_product(), 'ultimate')
  on conflict (user_id, source, source_ref) do nothing;
  return case when found then 'recorded' else 'already' end;
end;
$$;

-- A purchase ended by its payment's refund or dispute; false where none was running.
create function public.end_founder_purchase(p_payment text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  update public.entitlements set ends_at = now()
  where payment_ref = p_payment and source = 'purchase' and (ends_at is null or ends_at > now());
  return found;
end;
$$;

revoke execute on function
  public.record_founder_purchase(uuid, text, text), public.end_founder_purchase(text)
  from public, anon, authenticated;
grant execute on function
  public.record_founder_purchase(uuid, text, text), public.end_founder_purchase(text)
  to service_role;
