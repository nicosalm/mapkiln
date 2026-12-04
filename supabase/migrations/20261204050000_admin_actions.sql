-- What the admin area changes beyond entitlements (PLAN D46): an account suspended, or deleted as
-- it may delete itself, and a world given another owner or brought back from the trash. Each runs
-- under the service role alone, after the app has checked the admin and written the audit row.

-- When an account was suspended. Supabase's ban is what keeps it out, set first by the admin
-- area; this mark is what the area shows and what the gallery will read (PLAN D86).
alter table public.profiles add column suspended_at timestamptz;

create function public.admin_mark_suspended(p_user uuid, p_suspended boolean)
returns void
language sql security definer set search_path = ''
as $$
  update public.profiles set suspended_at = case when p_suspended then now() end where id = p_user;
$$;
revoke execute on function public.admin_mark_suspended(uuid, boolean) from public, anon, authenticated;
grant execute on function public.admin_mark_suspended(uuid, boolean) to service_role;

-- Deletes an account as `delete_my_account` deletes the caller's (PLAN D38): the worlds it owns,
-- their rooms emptied, then the account, which takes its place in others' worlds with it.
create function public.admin_delete_account(p_user uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.worlds where owner_id = p_user;
  delete from auth.users where id = p_user;
end;
$$;
revoke execute on function public.admin_delete_account(uuid) from public, anon, authenticated;
grant execute on function public.admin_delete_account(uuid) to service_role;

-- Gives a world to another account. Whoever owned it stays on as an editor, for the new owner to
-- keep or remove; the room hears of both roles as any change of role.
create function public.admin_transfer_world(p_world uuid, p_owner uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  previous uuid;
begin
  select w.owner_id into previous from public.worlds w where w.id = p_world for update;
  if not found then
    raise exception 'no world has this id' using errcode = 'no_data_found';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_owner) then
    raise exception 'no account has this id' using errcode = 'no_data_found';
  end if;
  if previous = p_owner then
    return;
  end if;
  update public.world_members set role = 'editor' where world_id = p_world and user_id = previous;
  insert into public.world_members (world_id, user_id, role)
  values (p_world, p_owner, 'owner')
  on conflict (world_id, user_id) do update set role = 'owner';
  update public.worlds set owner_id = p_owner where id = p_world;
end;
$$;
revoke execute on function public.admin_transfer_world(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_transfer_world(uuid, uuid) to service_role;

-- Brings a world back from the trash, whoever's it is; false where it was not there.
create function public.admin_restore_world(p_world uuid)
returns boolean
language sql security definer set search_path = ''
as $$
  with restored as (
    update public.worlds set deleted_at = null where id = p_world and deleted_at is not null returning id
  )
  select exists (select 1 from restored);
$$;
revoke execute on function public.admin_restore_world(uuid) from public, anon, authenticated;
grant execute on function public.admin_restore_world(uuid) to service_role;

-- The account as the admin area shows it, now with when it was suspended.
create or replace function public.admin_account(p_user uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', u.id,
    'email', u.email,
    'displayName', p.display_name,
    'createdAt', u.created_at,
    'lastSignInAt', u.last_sign_in_at,
    'suspendedAt', p.suspended_at,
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
