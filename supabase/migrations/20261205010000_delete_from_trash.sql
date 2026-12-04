-- A world in the trash deleted permanently by its owner, before its days there are out (PLAN D38).
-- Its room and what is stored of it go as they do in the nightly run, by the `purge_room` trigger.
create function public.delete_world(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if private.world_role_of(p_id) is distinct from 'owner' then
    raise exception 'only the owner can delete a world' using errcode = 'insufficient_privilege';
  end if;
  if (select w.deleted_at from public.worlds w where w.id = p_id) is null then
    raise exception 'a world is moved to the trash before it is deleted' using errcode = 'check_violation';
  end if;
  delete from public.worlds where id = p_id;
end;
$$;
revoke execute on function public.delete_world(uuid) from public, anon;
grant execute on function public.delete_world(uuid) to authenticated;
