-- Who redeemed a batch's codes (PLAN D88, 2026-12-19): each redemption is the entitlement row it
-- wrote (source 'promo', source_ref the code's id), listed with its account's name, username and
-- email, the code and when, the newest first, a page at a time.

create index entitlements_promo_ref_idx on public.entitlements (source_ref) where source = 'promo';

create function public.admin_batch_redemptions(p_batch text, p_limit integer, p_offset integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with redemptions as (
    select e.user_id, p.display_name::text as display_name, p.username, u.email::text as email,
           c.code, e.created_at
    from public.promo_codes c
    join public.entitlements e on e.source = 'promo' and e.source_ref = c.id::text
    join public.profiles p on p.id = e.user_id
    join auth.users u on u.id = e.user_id
    where c.batch = p_batch
  )
  select jsonb_build_object(
    'total', (select count(*) from redemptions),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'accountId', r.user_id,
        'name', r.display_name,
        'username', r.username,
        'email', r.email,
        'code', r.code,
        'redeemedAt', r.created_at
      ) order by r.created_at desc, r.user_id)
      from (
        select * from redemptions order by created_at desc, user_id
        limit private.page_limit(p_limit) offset greatest(p_offset, 0)
      ) r
    ), '[]'::jsonb)
  );
$$;

revoke execute on function public.admin_batch_redemptions(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.admin_batch_redemptions(text, integer, integer) to service_role;
