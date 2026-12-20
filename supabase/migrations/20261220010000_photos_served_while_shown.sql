-- An account's photo (PLAN D54). Its address outlives hiding it, which keeps the photo for the
-- switch back, so the avatar route serves an address only while Postgres says it is the photo
-- shown. An upload was stored in R2 before the day's changes were counted, so a loop of them cost
-- a write and a delete each: the route now asks first whether a change is left.

create function public.photo_shown_key(p_account uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select p.photo_key from public.profiles p where p.id = p_account and p.photo_shown
$$;

create function public.photo_change_left()
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  if caller is null then
    raise exception 'sign in to change your photo' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select c.count < private.photo_changes_per_day()
    from private.rate_counts c
    where c.user_id = caller and c.kind = 'photoChanges'
      and c.window_start = date_trunc('day', now(), 'UTC')
  ), true);
end;
$$;

revoke execute on function public.photo_shown_key(uuid), public.photo_change_left() from public, anon, authenticated;
grant execute on function public.photo_shown_key(uuid) to anon, authenticated;
grant execute on function public.photo_change_left() to authenticated;
