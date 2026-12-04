-- The admin area (PLAN D43–D47): what its server code asks Postgres, under the service role and
-- no other. The app lets a request in only for an account ADMIN_USER_IDS names, signed in with
-- its second factor, and writes the request's row of `admin_audit_log` before anything here runs.

-- Accounts whose email or name holds what was typed, or whose id it is, newest first; nothing
-- typed lists the newest.
create function public.admin_find_accounts(p_query text, p_limit integer)
returns table (
  id uuid,
  email text,
  display_name text,
  created_at timestamptz,
  last_sign_in_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select u.id, u.email::text, p.display_name::text, u.created_at, u.last_sign_in_at
  from auth.users u
  left join public.profiles p on p.id = u.id
  where btrim(p_query) = ''
     or u.id::text = lower(btrim(p_query))
     or u.email ilike '%' || btrim(p_query) || '%'
     or p.display_name ilike '%' || btrim(p_query) || '%'
  order by u.created_at desc, u.id
  limit p_limit;
$$;
revoke execute on function public.admin_find_accounts(text, integer) from public, anon, authenticated;
grant execute on function public.admin_find_accounts(text, integer) to service_role;

-- One account as the admin area shows it: who it is, the worlds it owns, and what it holds.
create function public.admin_account(p_user uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', u.id,
    'email', u.email,
    'displayName', p.display_name,
    'createdAt', u.created_at,
    'lastSignInAt', u.last_sign_in_at,
    'secondFactor', exists (
      select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'
    ),
    'worlds', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id,
        'name', w.name,
        'docBytes', w.doc_bytes,
        'visibility', w.visibility,
        'updatedAt', w.updated_at,
        'deletedAt', w.deleted_at,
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
revoke execute on function public.admin_account(uuid) from public, anon, authenticated;
grant execute on function public.admin_account(uuid) to service_role;

-- Ends one of an account's grants still running, as a refund ends a purchase, at Postgres's own
-- time, so it holds at once by the clock every check reads; false where none was running.
create function public.admin_end_grant(p_user uuid, p_entitlement uuid)
returns boolean
language sql security definer set search_path = ''
as $$
  with ended as (
    update public.entitlements e set ends_at = now()
    where e.id = p_entitlement and e.user_id = p_user and e.source = 'grant'
      and (e.ends_at is null or e.ends_at > now())
    returning e.id
  )
  select exists (select 1 from ended);
$$;
revoke execute on function public.admin_end_grant(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_end_grant(uuid, uuid) to service_role;
