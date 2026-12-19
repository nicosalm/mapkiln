-- Shorter names (PLAN D125, Nico's call, 2026-12-18): a username of at most 15 characters and a
-- display name of at most 50, as the common services hold them; 30 and 60 ran past what a card,
-- a list or a bar can show. A username that is longer is given a free one from it, as sign-up
-- gives one, and a display name that is longer is cut. The names' checks read these functions.

create or replace function private.username_max_length() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 15 $$;

create or replace function private.display_name_max_length() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 50 $$;

-- One at a time, so each new username is free of those given before it.
do $$
declare
  long record;
begin
  for long in select p.id, p.username from public.profiles p where char_length(p.username) > 15 order by p.created_at loop
    update public.profiles set username = private.free_username(long.username) where id = long.id;
  end loop;
end;
$$;

update public.profiles
set display_name = btrim(left(display_name, private.display_name_max_length()))
where char_length(display_name) > private.display_name_max_length();
