-- The local stack's settings, run by `supabase db reset` (and once by hand on a stack made before
-- this file): where Postgres finds the realtime Worker under `wrangler dev`, seen from its
-- container, and the secret both sides share (apps/realtime/.dev.vars). Local values only.
select vault.create_secret('http://host.docker.internal:8787', 'realtime_url')
where not exists (select 1 from vault.secrets where name = 'realtime_url');
select vault.create_secret('local-room-refresh-secret', 'room_refresh_secret')
where not exists (select 1 from vault.secrets where name = 'room_refresh_secret');
