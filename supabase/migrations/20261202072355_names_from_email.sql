-- Everyone in a world is known to the others by a name (PLAN D15). An account whose way of
-- signing in gives none (a code by email) starts with the part of its email before the @, which
-- it may change; the address itself never shows to anyone else.

create or replace function private.create_profile()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  given text := coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    new.raw_user_meta_data ->> 'user_name',
    split_part(new.email, '@', 1)
  );
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    nullif(left(btrim(given), private.display_name_max_length()), ''),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture')
  );
  return new;
end;
$$;

update public.profiles p
set display_name = nullif(left(btrim(split_part(u.email, '@', 1)), private.display_name_max_length()), '')
from auth.users u
where u.id = p.id and p.display_name is null;
