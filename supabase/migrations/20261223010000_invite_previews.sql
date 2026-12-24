-- The world, sender and role behind an invite link (PLAN D15), for the invite page to show before
-- sign-in. It reveals nothing new: anyone with an invite link can already join the world, and an
-- invite email already names the world and the sender.
create function public.invite_preview(p_token text)
returns table (world_name text, inviter_name text, role public.world_role)
language sql stable security definer set search_path = ''
as $$
  select w.name, p.display_name, i.role
  from (
    select l.world_id, l.role, null::uuid as inviter from public.world_invites l where l.token = p_token
    union all
    select e.world_id, e.role, e.invited_by from public.world_email_invites e where e.token = p_token
  ) i
  join public.worlds w on w.id = i.world_id and w.deleted_at is null
  -- An invite link comes from the world's owner. An email invite comes from the person who sent it.
  join public.profiles p on p.id = coalesce(i.inviter, w.owner_id)
$$;
revoke execute on function public.invite_preview(text) from public;
grant execute on function public.invite_preview(text) to anon, authenticated;
