-- A copyright takedown is tied to the one notice an admin reviewed and acted on (PLAN D92). The
-- owner's counter-notice carries their name, postal address and telephone, and goes on to the
-- senders of the notices tied to the takedown: when every open notice on the world was tied, anyone
-- could file one beside a real claim and be sent the owner's details. A takedown for a breach of
-- the terms closes the gallery's flags and leaves notices waiting. The four-argument takedown stays
-- for the app as deployed, until a later migration drops it (DEFERRED).

create function public.admin_take_down(p_world uuid, p_admin uuid, p_reason text, p_kind text, p_notice uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  taken record;
  takedown uuid;
  strikes integer;
begin
  if (p_kind = 'copyright') <> (p_notice is not null) then
    raise exception 'a takedown for copyright names its notice, and no other takedown does'
      using errcode = 'invalid_parameter_value';
  end if;
  select w.owner_id, w.name::text as name, w.takedown_reason into taken
  from public.worlds w where w.id = p_world for update;
  if not found then
    raise exception 'no such world' using errcode = 'no_data_found';
  end if;
  if taken.takedown_reason is not null then
    raise exception 'that world is already taken down' using errcode = 'check_violation';
  end if;
  if p_notice is not null and not exists (
    select 1 from public.reports r
    where r.id = p_notice and r.world_id = p_world and r.status = 'open' and r.details ? 'notice'
  ) then
    raise exception 'no such notice waits on that world' using errcode = 'no_data_found';
  end if;
  insert into public.takedowns (world_id, owner_id, kind, reason, taken_by)
  values (p_world, taken.owner_id, p_kind, p_reason, p_admin)
  returning id into takedown;
  update public.worlds set visibility = 'private', takedown_reason = p_reason where id = p_world;
  update public.reports r
  set status = 'taken_down', resolved_at = now(), resolved_by = p_admin, takedown_id = takedown
  where r.world_id = p_world and r.status = 'open' and (not r.details ? 'notice' or r.id = p_notice);
  strikes := private.standing_strikes(taken.owner_id);
  return jsonb_build_object(
    'ownerId', taken.owner_id,
    'ownerEmail', (select u.email from auth.users u where u.id = taken.owner_id),
    'worldName', taken.name,
    'strikes', strikes,
    'closes', p_kind = 'copyright' and strikes >= private.strikes_to_close()
  );
end;
$$;

-- A counter-notice is given to send on until it has been sent, so a second press sends nothing.
create or replace function public.admin_counter_notice(p_world uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'worldName', w.name,
    'counteredAt', t.countered_at,
    'counter', t.counter,
    'claimants', coalesce((
      select jsonb_agg(distinct r.details -> 'notice' ->> 'email')
      from public.reports r
      where r.takedown_id = t.id and r.details ? 'notice'
    ), '[]'::jsonb)
  )
  from public.takedowns t
  join public.worlds w on w.id = t.world_id
  where t.world_id = p_world and t.restored_at is null and t.countered_at is not null
    and t.counter_sent_at is null;
$$;

revoke execute on function public.admin_take_down(uuid, uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.admin_take_down(uuid, uuid, text, text, uuid) to service_role;
