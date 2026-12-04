-- The marks on the people in a world (PLAN D91; DATA_MODEL §5): its members, and whoever kept a
-- version of it, each with whether they hold the founder lifetime now. Postgres cannot read who is
-- staff, so the app's server adds that mark before anything reaches the browser.

-- Whether an account holds the founder lifetime now, bought or granted: a refund or staff taking
-- the grant back ends its row, and the mark with it.
create function private.holds_founder(p_user_id uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.entitlements e
    where e.user_id = p_user_id and e.product = private.founder_product()
      and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())
  );
$$;
revoke execute on function private.holds_founder(uuid) from public;

-- The gallery's cards ask the same.
create or replace view private.gallery_cards as
  select w.id, w.name::text as name, w.description::text as description, w.listed_at,
         w.vote_count as votes, w.owner_id, p.display_name::text as owner_name,
         private.holds_founder(w.owner_id) as founder,
         w.card_drawn_at
  from public.worlds w
  join public.profiles p on p.id = w.owner_id
  where w.visibility = 'listed' and w.deleted_at is null and p.suspended_at is null;

-- The people a world shows an avatar for, to anyone in it: in its share settings and its top bar,
-- and beside the versions they kept, members or not.
create function public.world_marks(p_world_id uuid)
returns table (user_id uuid, founder boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.world_role_of(p_world_id) is null then
    raise exception 'not a member of this world' using errcode = 'insufficient_privilege';
  end if;
  return query
    select shown.user_id, private.holds_founder(shown.user_id)
    from (
      select m.user_id from public.world_members m where m.world_id = p_world_id
      union
      select v.created_by from public.world_versions v
      where v.world_id = p_world_id and v.created_by is not null
    ) shown;
end;
$$;
revoke execute on function public.world_marks(uuid) from public, anon;
grant execute on function public.world_marks(uuid) to authenticated;
