-- What Postgres tells the realtime Worker is kept until the Worker has answered, and told again
-- where it has not. pg_net sends a message once: one lost, while the Worker was being deployed or
-- could not be reached, left someone removed from a world connected to it, or a deleted world's
-- document and pictures stored, and nothing came after to put it right.

create table private.worker_messages (
  -- What it is about. A later word on the same thing takes the place of an earlier one, so that
  -- one told again never undoes what came after it: which photo of an account's to keep, say.
  path text primary key,
  body jsonb not null,
  -- pg_net's own number for it, which its answer is found by.
  request_id bigint not null,
  sent_at timestamptz not null default now(),
  tries integer not null default 1
);
revoke all on table private.worker_messages from public, anon, authenticated;

-- How long a message waits for its answer before it is told again: 2 minutes, then twice as long
-- each time, and never more than 6 hours. It is not given up on.
create function private.message_retry_after(p_tries integer) returns interval
language sql immutable parallel safe set search_path = ''
as $$ select least(make_interval(mins => (2 ^ least(p_tries, 9))::integer), interval '6 hours') $$;

-- The most messages told again at once, every minute.
create function private.messages_per_run() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 50 $$;

-- Sends the realtime Worker a message; pg_net's number for it, or none where no Worker is named.
create function private.send_to_worker(p_path text, p_body jsonb)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  room_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'realtime_url');
  secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'room_refresh_secret');
begin
  if room_url is null or secret is null then
    return null;
  end if;
  return net.http_post(
    url := room_url || p_path,
    headers := jsonb_build_object('x-refresh-secret', secret),
    body := p_body
  );
end;
$$;
revoke execute on function private.send_to_worker(text, jsonb) from public;

-- Tells the realtime Worker something it must come to know, however often it takes.
create function private.tell_worker(p_path text, p_body jsonb default '{}')
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  sent bigint := private.send_to_worker(p_path, p_body);
begin
  if sent is null then
    return;
  end if;
  insert into private.worker_messages (path, body, request_id)
  values (p_path, p_body, sent)
  on conflict (path) do update
    set body = excluded.body, request_id = excluded.request_id, sent_at = now(), tries = 1;
end;
$$;
revoke execute on function private.tell_worker(text, jsonb) from public;

-- Lets go of the messages the Worker has answered, and tells it again of those it has not.
create function private.settle_worker_messages()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from private.worker_messages m
  using net._http_response r
  where r.id = m.request_id and r.status_code between 200 and 299;

  update private.worker_messages m
  set request_id = coalesce(private.send_to_worker(m.path, m.body), m.request_id),
      sent_at = now(),
      tries = m.tries + 1
  from (
    select w.path
    from private.worker_messages w
    where w.sent_at < now() - private.message_retry_after(w.tries)
    order by w.sent_at
    limit private.messages_per_run()
    for update skip locked
  ) late
  where m.path = late.path;
end;
$$;
revoke execute on function private.settle_worker_messages() from public;
select cron.schedule('settle-worker-messages', '* * * * *', 'select private.settle_worker_messages()');

create or replace function private.refresh_room(p_world_id uuid)
returns void
language sql security definer set search_path = ''
as $$ select private.tell_worker('/world/' || p_world_id || '/refresh') $$;

create or replace function private.purge_room(p_world_id uuid)
returns void
language sql security definer set search_path = ''
as $$ select private.tell_worker('/world/' || p_world_id || '/purge') $$;

create or replace function private.purge_photos(p_user uuid, p_keep text)
returns void
language sql security definer set search_path = ''
as $$ select private.tell_worker('/account/' || p_user || '/photos', jsonb_build_object('keep', p_keep)) $$;
