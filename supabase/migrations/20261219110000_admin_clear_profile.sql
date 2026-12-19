-- Staff clear a profile's bio or website (PLAN D135, D46, D92) without suspending the account,
-- through the service role, audited before it runs, as a photo is taken down. Its owner may write
-- another. The admin area's page of an account shows both, for staff to judge.

create function public.admin_clear_profile(p_user uuid, p_field text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if p_field = 'bio' then
    update public.profiles set bio = null where id = p_user and bio is not null;
  elsif p_field = 'website' then
    update public.profiles set website = null where id = p_user and website is not null;
  else
    raise exception 'staff clear a profile''s bio or website' using errcode = 'check_violation';
  end if;
  return found;
end;
$$;
revoke execute on function public.admin_clear_profile(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_clear_profile(uuid, text) to service_role;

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
    'bio', p.bio,
    'website', p.website,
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
