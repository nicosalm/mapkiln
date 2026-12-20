-- A world takes every copyright notice sent to it (PLAN D92). It refused one once five waited,
-- so anyone could file five, without an account, and a real claimant was refused behind them. Each
-- takedown for copyright is now made from the one notice an admin reviewed, so notices left waiting
-- cost only the queue's length.

create or replace function public.file_copyright_notice(
  p_world_id uuid, p_work text, p_infringing text, p_name text, p_email text, p_address text, p_phone text,
  p_signature text
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  work text := btrim(coalesce(p_work, ''));
  infringing text := btrim(coalesce(p_infringing, ''));
  claimant text := btrim(coalesce(p_name, ''));
  email text := btrim(coalesce(p_email, ''));
  address text := btrim(coalesce(p_address, ''));
  phone text := btrim(coalesce(p_phone, ''));
  signature text := btrim(coalesce(p_signature, ''));
begin
  if not exists (select 1 from public.worlds w where w.id = p_world_id and w.deleted_at is null) then
    raise exception 'no world is at that address' using errcode = 'no_data_found';
  end if;
  if work = '' or infringing = '' or claimant = '' or signature = '' or position('@' in email) < 2 then
    raise exception 'a notice gives the work, what infringes it, a name, an email address and a signature'
      using errcode = 'check_violation';
  end if;
  if greatest(char_length(work), char_length(infringing), char_length(address)) > private.notice_text_max_length()
     or greatest(char_length(claimant), char_length(email), char_length(phone), char_length(signature))
        > private.notice_line_max_length() then
    raise exception 'a part of the notice is too long' using errcode = 'check_violation';
  end if;
  insert into public.reports (world_id, kind, details)
  values (p_world_id, 'copyright', jsonb_build_object('notice', jsonb_strip_nulls(jsonb_build_object(
    'work', work,
    'infringing', infringing,
    'name', claimant,
    'email', email,
    'address', nullif(address, ''),
    'phone', nullif(phone, ''),
    'signature', signature
  ))));
end;
$$;

drop function private.open_notices_per_world();
