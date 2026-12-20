-- A takedown closes the gallery's flags on the world with it, and ties to itself the one notice an
-- admin acted on (PLAN D92). A flag carries no details, and the five-argument takedown closed only
-- reports whose details named no notice, so it left every flag open.
create or replace function public.admin_take_down(p_world uuid, p_admin uuid, p_reason text, p_kind text, p_notice uuid)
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
  where r.world_id = p_world and r.status = 'open' and (r.details is null or not r.details ? 'notice' or r.id = p_notice);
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

-- The four-argument takedown tied every waiting notice to a copyright takedown, so a notice filed
-- beside a real claim was sent the owner's counter-notice. The app names the notice through the
-- five-argument one since 2026-12-19, and the preview runs that app.
drop function if exists public.admin_take_down(uuid, uuid, text, text);
