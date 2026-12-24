-- Ends the invite links for viewing, which the Share dialog no longer offers (PLAN D156). The public
-- link does the same without an account, and email invites can still be for viewing. This waits
-- here because the previous Worker still shows both links (CLAUDE.md: migrations are additive
-- first). Move it into supabase/migrations under a new timestamp once the new Worker is live on
-- the hosted project.
create or replace function public.invite_links(p_world_id uuid)
returns table (role public.world_role, token text)
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_owner(p_world_id);
  insert into public.world_invites (world_id, role, token, created_by)
  values (p_world_id, 'editor', private.new_token(), (select auth.uid()))
  on conflict on constraint world_invites_pkey do nothing;
  return query
    select i.role, i.token from public.world_invites i where i.world_id = p_world_id and i.role = 'editor';
end;
$$;
delete from public.world_invites where role = 'viewer';
