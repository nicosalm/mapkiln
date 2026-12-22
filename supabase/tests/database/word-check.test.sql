begin;
select plan(13);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select tests.age_account(current_setting('t.ada')::uuid);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select tests.age_account(current_setting('t.bo')::uuid);
select set_config('t.holt', gen_random_uuid()::text, true);
select set_config('t.fen', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.ada')::uuid);
select public.create_world(current_setting('t.holt')::uuid, 'Holt');
select public.create_world(current_setting('t.fen')::uuid, 'Fen');
select public.set_visibility(current_setting('t.holt')::uuid, 'listed');
select public.set_visibility(current_setting('t.fen')::uuid, 'link');

-- The token the newest ask for a world's card holds.
create function pg_temp.card_token(p_world uuid)
returns text
language sql
as $$ select token from public.card_tokens where world_id = p_world order by asked_at desc limit 1 $$;

-- The flags the word check has filed on a world, the oldest first.
create function pg_temp.word_flags(p_world uuid)
returns table (kind text, reporter_id uuid, status text, note text)
language sql
as $$
  select r.kind, r.reporter_id, r.status, r.details ->> 'note'
  from public.reports r
  where r.world_id = p_world and r.details ->> 'source' = 'words'
  order by r.created_at, r.id
$$;

select tests.act_as_postgres();
select set_config('t.token', pg_temp.card_token(current_setting('t.holt')::uuid), true);
select set_config('t.link_token', pg_temp.card_token(current_setting('t.fen')::uuid), true);

-- Filed with the token of a listed world's card

select tests.act_as_anon();
select results_eq(
  $$ select world_name, first from public.flag_for_words(current_setting('t.token'), array['  Foulford ', 'Badwick', 'Foulford', '']) $$,
  $$ values ('Holt', true) $$,
  'the names found in a listed world are flagged with its card''s token, and the flag is its first'
);
select tests.act_as_postgres();
select results_eq(
  $$ select * from pg_temp.word_flags(current_setting('t.holt')::uuid) $$,
  $$ values ('offensive', null::uuid, 'open', 'Word check: Badwick, Foulford') $$,
  'as inappropriate content from no one, waiting for review, its note naming each name once'
);

select tests.act_as_anon();
select is_empty(
  $$ select 1 from public.flag_for_words(current_setting('t.token'), array['Foulford', 'Badwick']) $$,
  'the same names are not flagged again'
);
select is_empty(
  $$ select 1 from public.flag_for_words(current_setting('t.token'), array[]::text[]) $$,
  'no names found files nothing'
);
select is_empty(
  $$ select 1 from public.flag_for_words(current_setting('t.token'), array['  ', '']) $$,
  'nor do names that are blank'
);
select is_empty(
  $$ select 1 from public.flag_for_words('no-such-token', array['Foulford']) $$,
  'a token that asks for no card flags nothing'
);
select is_empty(
  $$ select 1 from public.flag_for_words(current_setting('t.link_token'), array['Foulford']) $$,
  'a world open by its link alone is not in the gallery, and is not flagged'
);

-- Dismissed flags stay dismissed; other names are flagged anew

select tests.act_as_postgres();
update public.reports set status = 'dismissed', resolved_at = now()
where world_id = current_setting('t.holt')::uuid;
select tests.act_as_anon();
select is_empty(
  $$ select 1 from public.flag_for_words(current_setting('t.token'), array['Badwick', 'Foulford']) $$,
  'names staff dismissed are not put to them again'
);
select results_eq(
  $$ select first from public.flag_for_words(current_setting('t.token'), array['Foulford', 'Badwick', 'Vilemoor']) $$,
  $$ values (true) $$,
  'a name found since is flagged, first again now that none waits'
);
select tests.act_as(current_setting('t.bo')::uuid);
do $$ begin perform public.flag_world(current_setting('t.holt')::uuid, 'spam', null); end $$;
select tests.act_as_anon();
select results_eq(
  $$ select first from public.flag_for_words(current_setting('t.token'), array['Grimhollow']) $$,
  $$ values (false) $$,
  'and is not the first while another flag waits on the world'
);

select tests.act_as_postgres();
select is(
  (select count(*)::integer from pg_temp.word_flags(current_setting('t.holt')::uuid)), 3,
  'three flags in all were filed on the world'
);
select is(
  (
    select jsonb_array_length(r.details -> 'names')
    from public.reports r
    where r.world_id = current_setting('t.holt')::uuid and r.details ->> 'note' like '%Grimhollow%'
  ), 1,
  'each keeps the names it was filed for'
);

-- The limits on what one check reports

select tests.act_as_postgres();
delete from public.reports where world_id = current_setting('t.holt')::uuid;
select tests.act_as_anon();
do $$ begin
  perform public.flag_for_words(
    current_setting('t.token'),
    (select array_agg('Name ' || lpad(n::text, 2, '0') || repeat('x', 60)) from generate_series(1, 25) n)
  );
end $$;
select tests.act_as_postgres();
select is(
  (
    select array[jsonb_array_length(r.details -> 'names'), char_length(r.details -> 'names' ->> 0)]
    from public.reports r where r.world_id = current_setting('t.holt')::uuid
  ),
  array[10, 40],
  'a check reports ten names at most, each cut to forty characters'
);

select * from finish();
rollback;
