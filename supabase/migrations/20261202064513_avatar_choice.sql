-- Choosing the photo on one's avatar (PLAN D54): the photo of any way one signs in with, or
-- initials. What is chosen is the way, not an address, so the photo follows the provider's own,
-- and nobody can point their avatar at a picture of their choosing.

alter table public.profiles add column avatar_source text
  check (avatar_source is null or char_length(avatar_source) between 1 and 40);

-- A provider's photo, under whichever key it gives one.
create function private.photo_of(identity_data jsonb)
returns text
language sql immutable set search_path = ''
as $$ select nullif(coalesce(identity_data ->> 'avatar_url', identity_data ->> 'picture'), '') $$;

update public.profiles p
set avatar_source = 'initials'
where p.avatar_hidden;

update public.profiles p
set avatar_source = i.provider
from auth.identities i
where i.user_id = p.id and p.avatar_source is null and private.photo_of(i.identity_data) = p.avatar_url;

-- A provider's photo reaches the profile when it is the one chosen (kept current as the provider
-- changes it), and when none is chosen yet: the first way that brings a photo gives it.
create function private.follow_identity_photo()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  photo text := private.photo_of(new.identity_data);
begin
  if photo is null then
    return new;
  end if;
  update public.profiles
  set avatar_url = photo, avatar_source = new.provider
  where id = new.user_id
    and (avatar_source = new.provider or avatar_source is null);
  return new;
end;
$$;
revoke execute on function private.follow_identity_photo() from public;

create trigger follow_identity_photo
  after insert or update of identity_data on auth.identities
  for each row execute function private.follow_identity_photo();

create function public.choose_avatar(p_source text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  photo text;
begin
  if caller is null then
    raise exception 'sign in to choose a photo' using errcode = 'insufficient_privilege';
  end if;
  if p_source = 'initials' then
    update public.profiles set avatar_source = 'initials', avatar_hidden = true where id = caller;
    return;
  end if;
  select private.photo_of(i.identity_data) into photo
  from auth.identities i
  where i.user_id = caller and i.provider = p_source
  order by i.updated_at desc nulls last
  limit 1;
  if photo is null then
    raise exception 'that way of signing in gives no photo' using errcode = 'no_data_found';
  end if;
  update public.profiles
  set avatar_url = photo, avatar_source = p_source, avatar_hidden = false
  where id = caller;
end;
$$;

revoke execute on function public.choose_avatar(text) from public, anon;
grant execute on function public.choose_avatar(text) to authenticated;

-- Initials are chosen through choose_avatar now, with the rest of the choice.
revoke update (avatar_hidden) on table public.profiles from authenticated;
