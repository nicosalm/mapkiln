-- Copyright complaints now come to support by email, and staff take a world down by its link
-- (PLAN D92). This removes copyright notices, strikes and counter-notices, and everything that only
-- served them. Every takedown is now the same: the world is made private and its owner is told why.

drop function public.file_copyright_notice(uuid, text, text, text, text, text, text, text);
drop function public.my_copyright_takedowns();
drop function public.file_counter_notice(uuid, text, text, text, text);
drop function public.admin_counter_notice(uuid);
drop function public.admin_mark_counter_sent(uuid);
drop function public.admin_take_down(uuid, uuid, text, text, uuid);
drop function private.standing_strikes(uuid);
drop function private.strikes_to_close();
drop function private.notice_text_max_length();
drop function private.notice_line_max_length();

-- Nothing reads the notices any more, and each holds its sender's name and contact details.
delete from public.reports where details ? 'notice';
update public.reports set kind = 'other' where kind = 'copyright';
update public.reports set status = 'taken_down' where status in ('countered', 'restored');
alter table public.reports
  drop column takedown_id,
  drop constraint reports_kind_check,
  add constraint reports_kind_check check (kind in ('spam', 'offensive', 'other')),
  drop constraint reports_status_check,
  add constraint reports_status_check check (status in ('open', 'dismissed', 'taken_down'));

-- A takedown recorded its owner and outlived its world only so that it could count as a strike.
delete from public.takedowns where world_id is null;
alter table public.takedowns
  drop column kind,
  drop column owner_id,
  drop column counter,
  drop column countered_at,
  drop column counter_sent_at,
  alter column world_id set not null,
  drop constraint takedowns_world_id_fkey,
  add constraint takedowns_world_id_fkey foreign key (world_id) references public.worlds on delete cascade;

-- An admin takes a world down: made private, so it leaves the gallery and its link and whoever is
-- viewing it from there is turned away, its open flags closed as taken down. Gives what the
-- owner's email says: their address and the world's name.
create function public.admin_take_down(p_world uuid, p_admin uuid, p_reason text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  taken record;
begin
  select w.owner_id, w.name::text as name, w.takedown_reason into taken
  from public.worlds w where w.id = p_world for update;
  if not found then
    raise exception 'no such world' using errcode = 'no_data_found';
  end if;
  if taken.takedown_reason is not null then
    raise exception 'that world is already taken down' using errcode = 'check_violation';
  end if;
  insert into public.takedowns (world_id, reason, taken_by) values (p_world, p_reason, p_admin);
  update public.worlds set visibility = 'private', takedown_reason = p_reason where id = p_world;
  update public.reports set status = 'taken_down', resolved_at = now(), resolved_by = p_admin
  where world_id = p_world and status = 'open';
  return jsonb_build_object(
    'ownerEmail', (select u.email from auth.users u where u.id = taken.owner_id),
    'worldName', taken.name
  );
end;
$$;
revoke execute on function public.admin_take_down(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_take_down(uuid, uuid, text) to service_role;

-- An admin lifts a world's takedown: its owner may share it again. It stays private until they do.
create or replace function public.admin_lift_takedown(p_world uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  update public.takedowns set restored_at = now() where world_id = p_world and restored_at is null;
  update public.worlds set takedown_reason = null where id = p_world and takedown_reason is not null;
  return found;
end;
$$;

-- The queue a page at a time: each world with flags still open, the one flagged most recently
-- first, with its newest flags, how many are open in all and whether it is already taken down.
create or replace function public.admin_flagged(p_limit integer, p_offset integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with flagged as (
    select r.world_id, max(r.created_at) as newest, count(*) as open_flags
    from public.reports r
    where r.status = 'open'
    group by r.world_id
  )
  select jsonb_build_object(
    'total', (select count(*) from flagged),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id,
        'name', w.name,
        'visibility', w.visibility,
        'takenDown', w.takedown_reason is not null,
        'ownerId', w.owner_id,
        'ownerName', p.display_name,
        'flagCount', q.open_flags,
        'flags', (
          select jsonb_agg(jsonb_build_object(
            'id', r.id, 'kind', r.kind, 'note', r.details ->> 'note', 'createdAt', r.created_at
          ) order by r.created_at desc, r.id)
          from (
            select * from public.reports r
            where r.world_id = w.id and r.status = 'open'
            order by r.created_at desc, r.id
            limit private.flags_shown()
          ) r
        )
      ) order by q.newest desc, w.id)
      from (
        select * from flagged order by newest desc, world_id
        limit private.page_limit(p_limit) offset greatest(p_offset, 0)
      ) q
      join public.worlds w on w.id = q.world_id
      join public.profiles p on p.id = w.owner_id
    ), '[]'::jsonb)
  );
$$;

-- The worlds taken down now, the latest taken down first, a page at a time.
create or replace function public.admin_taken_down(p_limit integer, p_offset integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with taken as (
    select w.id, w.name, w.owner_id, w.takedown_reason,
           (select max(t.taken_at) from public.takedowns t where t.world_id = w.id) as taken_at
    from public.worlds w
    where w.takedown_reason is not null
  )
  select jsonb_build_object(
    'total', (select count(*) from taken),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'name', t.name,
        'ownerId', t.owner_id,
        'ownerName', p.display_name,
        'reason', t.takedown_reason,
        'takenAt', t.taken_at
      ) order by t.taken_at desc nulls last, t.id)
      from (
        select * from taken order by taken_at desc nulls last, id
        limit private.page_limit(p_limit) offset greatest(p_offset, 0)
      ) t
      join public.profiles p on p.id = t.owner_id
    ), '[]'::jsonb)
  );
$$;

-- The owner's view of how the world is shared: its visibility, its public link, and why it was
-- taken down while it is.
drop function public.world_sharing(uuid);
create function public.world_sharing(p_world_id uuid)
returns table (visibility text, public_token text, takedown_reason text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_owner(p_world_id);
  return query
    select w.visibility, w.public_token, w.takedown_reason from public.worlds w where w.id = p_world_id;
end;
$$;
revoke execute on function public.world_sharing(uuid) from public, anon;
grant execute on function public.world_sharing(uuid) to authenticated;
