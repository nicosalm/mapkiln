-- Staff reset a display name or a username that breaks the terms (PLAN D46, D125, D135), as they
-- clear a bio or a website: through the service role, audited before it runs. The display name
-- goes back to the default, and the username to a fresh one no account has, so the profile moves
-- to a new address. The owner's own name changes are not counted for it.

create or replace function public.admin_clear_profile(p_user uuid, p_field text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if p_field = 'bio' then
    update public.profiles set bio = null where id = p_user and bio is not null;
  elsif p_field = 'website' then
    update public.profiles set website = null where id = p_user and website is not null;
  elsif p_field = 'display_name' then
    update public.profiles set display_name = private.default_display_name()
    where id = p_user and display_name is distinct from private.default_display_name();
  elsif p_field = 'username' then
    update public.profiles set username = private.free_username(variadic array[]::text[])
    where id = p_user;
  else
    raise exception 'staff clear a profile''s bio, website, display name or username'
      using errcode = 'check_violation';
  end if;
  return found;
end;
$$;
revoke execute on function public.admin_clear_profile(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_clear_profile(uuid, text) to service_role;
