-- An account signed up by email took its address before the @ as its username and display name
-- (PLAN D125), and since every account has a public profile (D135) anyone could read it there, or
-- try an address to see whether it has an account. An account with no name from its provider now
-- starts as a plain username, mapmaker and digits, and as Mapmaker until it chooses a name: the
-- username tells two apart, as it does any two of one name.

-- The display name of an account whose provider gave it none.
create function private.default_display_name() returns text
language sql immutable parallel safe set search_path = ''
as $$ select 'Mapmaker' $$;

create or replace function private.create_profile()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  given text := coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    new.raw_user_meta_data ->> 'user_name'
  );
  username text;
  attempts constant integer := 5;
begin
  for attempt in 1 .. attempts loop
    begin
      username := private.free_username(
        new.raw_user_meta_data ->> 'user_name',
        new.raw_user_meta_data ->> 'preferred_username',
        new.raw_user_meta_data ->> 'full_name',
        new.raw_user_meta_data ->> 'name'
      );
      insert into public.profiles (id, display_name, username)
      values (
        new.id,
        coalesce(nullif(left(btrim(given), private.display_name_max_length()), ''), private.default_display_name()),
        username
      );
      return new;
    exception when unique_violation then
      if attempt = attempts then raise; end if;
    end;
  end loop;
end;
$$;

-- Accounts made before this: a username that could only have come from the email is given a
-- plain one, and a display name still the email before the @ becomes Mapmaker. One at a time, so
-- each new username sees the ones given before it.
do $$
declare
  account record;
  -- The shortest start of a username taken from the email, once digits were added to it.
  numbered_start constant integer := private.username_max_length() - 8;
begin
  for account in
    select p.id, p.username, p.display_name::text as display_name, split_part(u.email, '@', 1) as local,
      private.username_from(split_part(u.email, '@', 1)) as derived
    from public.profiles p join auth.users u on u.id = p.id
    where not exists (
      select 1
      from unnest(array[
        u.raw_user_meta_data ->> 'user_name', u.raw_user_meta_data ->> 'preferred_username',
        u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'
      ]) as given
      where char_length(private.username_from(given)) >= private.username_min_length()
        and not private.reserved_username(private.username_from(given))
    )
  loop
    if char_length(account.derived) >= private.username_min_length()
       and starts_with(account.username, left(account.derived, numbered_start)) then
      update public.profiles set username = private.free_username(variadic array[]::text[]) where id = account.id;
    end if;
    if account.display_name = left(btrim(account.local), private.display_name_max_length()) then
      update public.profiles set display_name = private.default_display_name() where id = account.id;
    end if;
  end loop;
end;
$$;
