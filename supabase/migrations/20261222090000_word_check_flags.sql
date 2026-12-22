-- The word check on a listed world (PLAN D130). As a listed world's card is drawn, the app reads
-- its names through a maintained word list and gives the ones found here, with the token Postgres
-- gave that drawing. A match files a flag for staff to judge, as a person's flag does: it unlists
-- nothing, since an invented place name can hold such a word by chance.

-- The most names one check reports, and the most of a name it quotes.
create function private.word_check_names_max() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 10 $$;

create function private.word_check_name_max_length() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 40 $$;

-- Files the flag, for a world in the gallery whose card is being drawn. Gives the world's name
-- and whether no other flag was waiting on it, for the app to tell staff of a world's first.
-- Gives nothing where it files none: the token is spent or not a listed world's, no names were
-- found, or the same names were flagged before. A flag staff dismissed is so not filed again
-- each time the card is drawn.
create function public.flag_for_words(p_token text, p_names text[])
returns table (world_name text, first boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  listed record;
  names text[];
  none_waiting boolean;
begin
  select c.id, c.name into listed
  from public.card_tokens t
  join private.gallery_cards c on c.id = t.world_id
  where t.token = p_token and t.expires_at > now();
  if not found then
    return;
  end if;
  select array_agg(quoted.name order by quoted.name) into names
  from (
    select distinct left(btrim(given.name), private.word_check_name_max_length()) as name
    from unnest(p_names) as given(name)
    where btrim(given.name) <> ''
    order by 1
    limit private.word_check_names_max()
  ) quoted;
  if names is null then
    return;
  end if;
  if exists (
    select 1 from public.reports r
    where r.world_id = listed.id and r.details ->> 'source' = 'words' and r.details -> 'names' = to_jsonb(names)
  ) then
    return;
  end if;
  none_waiting := not exists (
    select 1 from public.reports r where r.world_id = listed.id and r.status = 'open'
  );
  insert into public.reports (world_id, kind, details)
  values (
    listed.id,
    'offensive',
    jsonb_build_object(
      'source', 'words',
      'names', to_jsonb(names),
      'note', 'Word check: ' || array_to_string(names, ', ')
    )
  );
  return query select listed.name, none_waiting;
end;
$$;
revoke execute on function public.flag_for_words(text, text[]) from public;
grant execute on function public.flag_for_words(text, text[]) to anon, authenticated;
