begin;
select plan(26);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select tests.age_account(current_setting('t.ada')::uuid);
select set_config('t.holt', gen_random_uuid()::text, true);
select set_config('t.fen', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.ada')::uuid);
select public.create_world(current_setting('t.holt')::uuid, 'Holt');
select public.create_world(current_setting('t.fen')::uuid, 'Fen');

-- The token the newest ask for a world's card holds.
create function pg_temp.card_token(p_world uuid)
returns text
language sql
as $$ select token from public.card_tokens where world_id = p_world order by asked_at desc limit 1 $$;

-- Asked for as a world goes public

select tests.act_as_postgres();
select is_empty(
  $$ select 1 from public.card_tokens where world_id = current_setting('t.holt')::uuid $$,
  'a private world has no card asked for'
);
select tests.act_as(current_setting('t.ada')::uuid);
select public.set_visibility(current_setting('t.holt')::uuid, 'listed');
select tests.act_as_postgres();
select isnt(pg_temp.card_token(current_setting('t.holt')::uuid), null, 'listing a world asks for its card');
select isnt(
  (select card_asked_at from public.worlds where id = current_setting('t.holt')::uuid),
  null,
  'and notes when'
);
select set_config('t.token', pg_temp.card_token(current_setting('t.holt')::uuid), true);

-- The token opens the world to view and keeps one card

select tests.act_as_anon();
select results_eq(
  $$ select id from public.public_world(current_setting('t.token')) $$,
  $$ values (current_setting('t.holt')::uuid) $$,
  'a card''s token opens its world to view, for the page that draws it'
);
select is(public.public_card(current_setting('t.holt')::uuid), null, 'a world with no card kept has none to show');
select results_eq(
  $$ select world_id, asked_at from public.card_asked(current_setting('t.token')) $$,
  $$ values (current_setting('t.holt')::uuid, now()) $$,
  'the token says which world''s card it asks for, and as the world stood when'
);
select results_eq(
  $$ select world_id, replaced_at from public.keep_card(current_setting('t.token')) $$,
  $$ values (current_setting('t.holt')::uuid, null::timestamptz) $$,
  'the page keeps the card it drew, of that world, replacing none'
);
select is(
  public.public_card(current_setting('t.holt')::uuid),
  now(),
  'anyone is shown it, as the world stood when it was asked for'
);
select throws_ok(
  $$ select * from public.keep_card(current_setting('t.token')) $$,
  '42501', null,
  'a token keeps one card only'
);
select is_empty(
  $$ select 1 from public.public_world(current_setting('t.token')) $$,
  'and opens the world no longer once it has'
);

-- An older ask never replaces a newer card, and a private world takes none

select tests.act_as_postgres();
insert into public.card_tokens (token, world_id, asked_at, expires_at) values
  ('older-ask', current_setting('t.holt')::uuid, now() - interval '1 minute', now() + interval '5 minutes'),
  ('newer-ask', current_setting('t.holt')::uuid, now() + interval '1 minute', now() + interval '5 minutes');
select tests.act_as_anon();
select throws_ok(
  $$ select * from public.keep_card('older-ask') $$,
  'P0002', null,
  'a card asked for before the one kept is not kept'
);
select results_eq(
  $$ select replaced_at from public.keep_card('newer-ask') $$,
  $$ values (now()) $$,
  'one asked for after it replaces it, and says which it replaced'
);
select tests.act_as(current_setting('t.ada')::uuid);
select public.set_visibility(current_setting('t.holt')::uuid, 'private');
select tests.act_as_postgres();
insert into public.card_tokens (token, world_id, asked_at, expires_at)
values ('private-ask', current_setting('t.holt')::uuid, now() + interval '2 minutes', now() + interval '5 minutes');
select tests.act_as_anon();
select is_empty(
  $$ select 1 from public.public_world('private-ask') $$,
  'a card''s token opens no world gone private'
);
select is(public.public_card(current_setting('t.holt')::uuid), null, 'whose card is shown to no one');
select is_empty(
  $$ select 1 from public.card_asked('private-ask') $$,
  'and of which none is asked for'
);

-- Out of date, every few minutes

select tests.act_as(current_setting('t.ada')::uuid);
select public.set_visibility(current_setting('t.fen')::uuid, 'link');
select tests.act_as_postgres();
update public.worlds
set updated_at = '2000-01-02', card_drawn_at = '2000-01-01', card_asked_at = '2000-01-01'
where id = current_setting('t.fen')::uuid;
delete from public.card_tokens where world_id = current_setting('t.fen')::uuid;
select private.ask_for_cards();
select is(
  (select count(*)::integer from public.card_tokens where world_id = current_setting('t.fen')::uuid),
  1,
  'a public world changed since its card was drawn has another asked for'
);
select private.ask_for_cards();
select is(
  (select count(*)::integer from public.card_tokens where world_id = current_setting('t.fen')::uuid),
  1,
  'once, until it changes again'
);
-- Beside any others of this database that are due.
create or replace function private.cards_per_run() returns integer
language sql immutable parallel safe set search_path = '' as $$ select 1000000 $$;
create function pg_temp.asked_for() returns integer language sql as $$
  select count(*)::integer from public.card_tokens where world_id = current_setting('t.fen')::uuid;
$$;
-- The world as it is some minutes after its card was last asked for, that many misses into a row.
create function pg_temp.some_minutes_on(p_minutes integer, p_misses integer, p_changed boolean) returns void language sql as $$
  update public.worlds
  set card_asked_at = now() - make_interval(mins => p_minutes, secs => 1), card_misses = p_misses, card_drawn_at = null,
      updated_at = case when p_changed then now() else '2000-01-02' end
  where id = current_setting('t.fen')::uuid;
  select private.ask_for_cards();
$$;

select pg_temp.some_minutes_on(9, 0, true);
select is(pg_temp.asked_for(), 1, 'a world changed again soon after its card was asked for waits');
select pg_temp.some_minutes_on(10, 0, true);
select is(pg_temp.asked_for(), 2, 'and has another asked for once in a while');
select is(
  (select card_misses::integer from public.worlds where id = current_setting('t.fen')::uuid),
  1,
  'one asked for that never came is counted'
);
select pg_temp.some_minutes_on(19, 1, false);
select is(pg_temp.asked_for(), 2, 'after which it waits twice as long');
select pg_temp.some_minutes_on(20, 1, false);
select is(pg_temp.asked_for(), 3, 'and is then asked for again');
select pg_temp.some_minutes_on(100000, private.card_misses_max(), false);
select is(pg_temp.asked_for(), 3, 'one that fails time after time is asked for no more');
select pg_temp.some_minutes_on(100000, private.card_misses_max(), true);
select is(pg_temp.asked_for(), 4, 'until the world has changed');
update public.worlds set card_asked_at = '2000-01-01', card_drawn_at = '2000-01-02', card_misses = 3
where id = current_setting('t.fen')::uuid;
select private.ask_for_cards();
select is(
  (select card_misses::integer from public.worlds where id = current_setting('t.fen')::uuid),
  0,
  'and a card that came ends the count'
);
update public.worlds set card_drawn_at = now() where id = current_setting('t.fen')::uuid;
delete from public.card_tokens where world_id = current_setting('t.fen')::uuid;
update public.worlds set card_asked_at = '2000-01-01' where id = current_setting('t.fen')::uuid;
select private.ask_for_cards();
select is_empty(
  $$ select 1 from public.card_tokens where world_id = current_setting('t.fen')::uuid $$,
  'a card of the world as it stands is not drawn again'
);

select * from finish();
rollback;
