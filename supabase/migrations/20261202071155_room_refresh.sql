-- A world's room hears when its sharing changes (DATA_MODEL §7): someone's role changed or they
-- were removed, the world went private or its public link was made new, or it went to the trash.
-- The room then asks again who may be in it. The call goes through pg_net, which sends it after
-- the transaction and keeps no one waiting. Where the room is and the secret it checks come from
-- Vault ('realtime_url', 'room_refresh_secret'), set for each environment; unset, nothing is sent.

create extension if not exists pg_net with schema extensions;

create function private.refresh_room(p_world_id uuid)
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
    url := room_url || '/world/' || p_world_id || '/refresh',
    headers := jsonb_build_object('x-refresh-secret', secret),
    body := '{}'::jsonb
  );
end;
$$;
revoke execute on function private.refresh_room(uuid) from public;

create function private.refresh_room_for_member()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.refresh_room(coalesce(new.world_id, old.world_id));
  return null;
end;
$$;
revoke execute on function private.refresh_room_for_member() from public;

create function private.refresh_room_for_world()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.refresh_room(new.id);
  return null;
end;
$$;
revoke execute on function private.refresh_room_for_world() from public;

-- Someone joining needs no word: they connect after joining.
create trigger refresh_room
  after update or delete on public.world_members
  for each row execute function private.refresh_room_for_member();

create trigger refresh_room
  after update of visibility, public_token, deleted_at on public.worlds
  for each row execute function private.refresh_room_for_world();
