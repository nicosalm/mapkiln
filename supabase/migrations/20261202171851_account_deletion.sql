-- Deleting for good (PLAN D38, DATA_MODEL §8): a world's room is emptied when its row goes, the
-- trash is emptied of worlds left there 30 days, and a person may delete their account, which
-- deletes the worlds they own and leaves everyone else's.

create extension if not exists pg_cron;

-- The room keeps a world's document; once the world's row is gone, so must that be. The call
-- goes through pg_net after the transaction, to the room's address with the shared secret.
create function private.purge_room(p_world_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  room_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'realtime_url');
  secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'room_refresh_secret');
begin
  if room_url is null or secret is null then
    return;
  end if;
  perform net.http_post(
    url := room_url || '/world/' || p_world_id || '/purge',
    headers := jsonb_build_object('x-refresh-secret', secret),
    body := '{}'::jsonb
  );
end;
$$;
revoke execute on function private.purge_room(uuid) from public;

create function private.purge_room_for_world()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.purge_room(old.id);
  return null;
end;
$$;
revoke execute on function private.purge_room_for_world() from public;

create trigger purge_room
  after delete on public.worlds
  for each row execute function private.purge_room_for_world();

-- How long a world stays in the trash before it is deleted for good.
create function private.trash_days() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 30 $$;

create function private.empty_trash()
returns void
language sql security definer set search_path = ''
as $$
  delete from public.worlds
  where deleted_at is not null and deleted_at < now() - make_interval(days => private.trash_days());
$$;
revoke execute on function private.empty_trash() from public;

select cron.schedule('empty-trash', '17 4 * * *', 'select private.empty_trash()');

-- Deletes the caller's account: the worlds they own (and so their rooms), then the account, which
-- takes their profile and their place in others' worlds with it. Others' worlds stay theirs.
create function public.delete_my_account()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  if caller is null or not private.second_factor_satisfied() then
    raise exception 'sign in to delete your account' using errcode = 'insufficient_privilege';
  end if;
  delete from public.worlds where owner_id = caller;
  delete from auth.users where id = caller;
end;
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
