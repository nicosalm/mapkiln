-- An account's own rows of entitlements, each with whether it runs now by Postgres's clock. The
-- plan and the founder mark are told by the database's time, never a device's or a server's: a
-- purchase's row starts at the database's now, which another clock may not have reached when the
-- buyer comes back from the checkout.
create function public.my_holdings()
returns table (tier text, product text, starts_at timestamptz, ends_at timestamptz, running boolean)
language sql stable security definer set search_path = ''
as $$
  select e.tier, e.product, e.starts_at, e.ends_at,
         e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())
  from public.entitlements e
  where e.user_id = (select auth.uid()) and private.second_factor_satisfied()
  order by e.created_at desc;
$$;
revoke execute on function public.my_holdings() from public, anon;
grant execute on function public.my_holdings() to authenticated;
