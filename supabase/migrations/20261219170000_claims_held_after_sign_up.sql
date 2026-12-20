-- A guest's worlds claimed into an account (PLAN D21, D90). Signing up brings a browser's worlds
-- in, as many as fair use allows and unrated, since they were made before the account was. Past the
-- account's first day a claim is held as a new world is, to the plan's limit and the hourly rate:
-- `claim_world` answers a direct call, and otherwise made room for any account past its plan.

-- Days from sign-up in which a claim goes past the plan's limit.
create function private.claim_account_days() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 1 $$;

create or replace function public.claim_world(p_id uuid, p_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  if private.account_younger_than(caller, private.claim_account_days()) then
    perform private.add_world(p_id, p_name, private.fair_use_worlds(caller), false);
  else
    perform private.add_world(p_id, p_name, private.quota_of(caller, 'maxWorlds'), true);
  end if;
end;
$$;
