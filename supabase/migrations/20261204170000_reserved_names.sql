-- Reserved words in display names (PLAN D91). The staff mark is what proves someone is staff, so
-- no name may imitate it: a name may not use the words staff, admin, moderator or MapKiln, read
-- with case, accents and look-alike letters folded, as a word of its own or two words run
-- together. Only whole words count, so a Staffan or a Stafford keeps their name. A name a sign-in
-- provider gives that uses one is left out; one a person writes is refused. Staff are held to it
-- too: their mark speaks for them.

create function private.reserved_name_words() returns text[]
language sql immutable parallel safe set search_path = ''
as $$ select array['staff', 'admin', 'moderator', 'mapkiln'] $$;

-- A name's letters as they read: lower case, accents dropped, and the digits, signs and letters of
-- other alphabets that pass for Latin ones read as those. An l passes for an i and rn for an m, so
-- both are read the one way.
create function private.folded_letters(p_text text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select replace(replace(
    translate(
      regexp_replace(normalize(lower(p_text), NFKD), '[̀-ͯ]', '', 'g'),
      '0134578@$|!аеорсхуікмнтвѕјԁӏαοικντρμ',
      'oieastbasiiaeopcxyikmhtbsjdiaoiknvtpm'
    ),
    'l', 'i'), 'rn', 'm');
$$;

-- Whether a name uses a reserved word: as one of its words, or as two of them run together.
create function private.reserved_name(p_name text) returns boolean
language sql immutable parallel safe set search_path = ''
as $$
  with words as (
    select w.word, w.at
    from regexp_split_to_table(private.folded_letters(coalesce(p_name, '')), '[^a-z]+')
      with ordinality as w(word, at)
    where w.word <> ''
  ),
  reserved as (
    select private.folded_letters(r) as word from unnest(private.reserved_name_words()) as r
  )
  select exists (
    select 1
    from words w
    left join words n on n.at = w.at + 1
    join reserved r on r.word = w.word or r.word = w.word || n.word
  );
$$;

create function private.hold_reserved_name()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if private.reserved_name(new.display_name) then
    if tg_op = 'INSERT' then
      new.display_name := null;
    else
      raise exception 'that name uses a reserved word' using errcode = 'check_violation', hint = 'reserved';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function private.hold_reserved_name() from public;

create trigger hold_reserved_name
  before insert or update of display_name on public.profiles
  for each row execute function private.hold_reserved_name();

-- Names written before the rule.
update public.profiles set display_name = null where private.reserved_name(display_name);
