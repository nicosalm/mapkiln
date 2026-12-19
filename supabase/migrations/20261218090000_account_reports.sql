-- Reports on people (PLAN D86, D130), beside flags on worlds: anyone signed in reports another
-- account once, for its photo, its name, impersonation or spam, with a note if they like, counted
-- with their flags toward a day's limit. Nothing changes until staff review it in the admin area,
-- where they open the account to act on it (its photo taken down, its name cleared, the account
-- suspended) and dismiss what needs nothing.

create table public.account_reports (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.profiles on delete cascade,
  -- None once the reporter's account is gone.
  reporter_id uuid references public.profiles on delete set null,
  kind text not null check (kind in ('photo', 'name', 'impersonation', 'spam')),
  note text check (note is null or char_length(note) <= private.flag_note_max_length()),
  status text not null default 'open' check (status in ('open', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  -- An admin's id, from config: no reference, so an admin may leave.
  resolved_by uuid
);
create unique index one_account_report_per_person on public.account_reports (account_id, reporter_id)
  where reporter_id is not null;
create index account_reports_reporter_id_idx on public.account_reports (reporter_id);
create index account_reports_open_idx on public.account_reports (account_id) where status = 'open';
alter table public.account_reports enable row level security;
revoke all on table public.account_reports from anon, authenticated;

-- Reports another account: its username where the report is the first waiting for review, so
-- staff are told of it by name, and none where others wait already.
create function public.report_account(p_account uuid, p_kind text, p_note text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  note text := nullif(btrim(coalesce(p_note, '')), '');
  first boolean;
begin
  if caller is null or not private.second_factor_satisfied() then
    raise exception 'sign in to report an account' using errcode = 'insufficient_privilege';
  end if;
  if p_account = caller then
    raise exception 'an account does not report itself' using errcode = 'invalid_parameter_value';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_account) then
    raise exception 'there is no such account' using errcode = 'no_data_found';
  end if;
  perform private.count_toward(caller, 'flags', date_trunc('day', now(), 'UTC'), private.flags_per_day());
  first := not exists (select 1 from public.account_reports r where r.account_id = p_account and r.status = 'open');
  insert into public.account_reports (account_id, reporter_id, kind, note)
  values (p_account, caller, p_kind, note);
  return case when first then (select p.username from public.profiles p where p.id = p_account) end;
end;
$$;

-- What the caller reported an account as, if they have.
create function public.my_account_report(p_account uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select r.kind from public.account_reports r
  where r.account_id = p_account and r.reporter_id = (select auth.uid());
$$;

revoke execute on function public.report_account(uuid, text, text), public.my_account_report(uuid) from public, anon;
grant execute on function public.report_account(uuid, text, text), public.my_account_report(uuid) to authenticated;

-- The accounts with reports waiting, the most recently reported first, each with its reports.
create function public.admin_reported_accounts(p_limit integer, p_offset integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with reported as (
    select r.account_id, max(r.created_at) as latest
    from public.account_reports r
    where r.status = 'open'
    group by r.account_id
  )
  select jsonb_build_object(
    'total', (select count(*) from reported),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'displayName', p.display_name,
        'username', p.username,
        'photo', p.photo_key,
        'reports', (
          select jsonb_agg(jsonb_build_object('kind', r.kind, 'note', r.note, 'createdAt', r.created_at)
                           order by r.created_at desc, r.id)
          from public.account_reports r
          where r.account_id = p.id and r.status = 'open'
        )
      ) order by page.latest desc, p.id)
      from (
        select * from reported order by latest desc, account_id
        limit private.page_limit(p_limit) offset greatest(p_offset, 0)
      ) page
      join public.profiles p on p.id = page.account_id
    ), '[]'::jsonb)
  );
$$;

-- Dismisses an account's reports waiting for review; how many there were.
create function public.admin_dismiss_account_reports(p_account uuid, p_admin uuid)
returns integer
language sql security definer set search_path = ''
as $$
  with dismissed as (
    update public.account_reports set status = 'dismissed', resolved_at = now(), resolved_by = p_admin
    where account_id = p_account and status = 'open'
    returning 1
  )
  select count(*)::integer from dismissed;
$$;

revoke execute on function public.admin_reported_accounts(integer, integer), public.admin_dismiss_account_reports(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.admin_reported_accounts(integer, integer), public.admin_dismiss_account_reports(uuid, uuid)
  to service_role;
