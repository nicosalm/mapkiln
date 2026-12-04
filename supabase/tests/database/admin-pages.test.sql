begin;
select plan(16);

-- A run's own accounts, named so a search finds them alone.
select set_config('t.tag', 'pages' || replace(gen_random_uuid()::text, '-', ''), true);
select set_config('t.page_max', private.admin_page_max()::text, true);
select set_config('t.one', tests.create_user(current_setting('t.tag') || ' One')::text, true);
select set_config('t.two', tests.create_user(current_setting('t.tag') || ' Two')::text, true);
select set_config('t.three', tests.create_user(current_setting('t.tag') || ' Three')::text, true);
update auth.users set created_at = now() - interval '3 days' where id = current_setting('t.one')::uuid;
update auth.users set created_at = now() - interval '2 days' where id = current_setting('t.two')::uuid;
update auth.users set created_at = now() - interval '1 day' where id = current_setting('t.three')::uuid;
insert into public.entitlements (user_id, source, source_ref, product, tier)
values (current_setting('t.two')::uuid, 'purchase', 'cs_' || gen_random_uuid(), 'founder_lifetime', 'ultimate');

-- Only the service role asks

select tests.act_as(current_setting('t.one')::uuid);
select throws_ok($$ select public.admin_accounts('', 10, 0) $$, '42501', null, 'an account lists no accounts');
select throws_ok($$ select public.admin_flagged(10, 0) $$, '42501', null, 'nor the flagged worlds');
select throws_ok($$ select public.admin_taken_down(10, 0) $$, '42501', null, 'nor the worlds taken down');
select throws_ok($$ select public.admin_batches(10, 0) $$, '42501', null, 'nor the batches of codes');
select throws_ok(
  $$ select public.admin_account_worlds(current_setting('t.one')::uuid, 10, 0) $$, '42501', null,
  'nor an account''s worlds'
);

-- Accounts, a page at a time

select tests.act_as_service_role();
select is(
  (select jsonb_build_object('total', a -> 'total', 'names', jsonb_path_query_array(a, '$.items[*].displayName'))
   from public.admin_accounts(current_setting('t.tag'), 2, 0) a),
  jsonb_build_object('total', 3, 'names', jsonb_build_array(
    current_setting('t.tag') || ' Three', current_setting('t.tag') || ' Two')),
  'a search gives how many match in all and its first page, the newest first'
);
select is(
  (select jsonb_path_query_array(a, '$.items[*].displayName') from public.admin_accounts(current_setting('t.tag'), 2, 2) a),
  jsonb_build_array(current_setting('t.tag') || ' One'),
  'and the page after it'
);
select is(
  (select jsonb_path_query_array(a, '$.items[*].founder') from public.admin_accounts(current_setting('t.tag'), 3, 0) a),
  '[false, true, false]'::jsonb,
  'each says whether it is a founder'
);
select ok(
  jsonb_array_length(public.admin_accounts('', 1000, 0) -> 'items') <= current_setting('t.page_max')::integer,
  'a page is never longer than the most the admin area asks for'
);

-- An account's worlds, a page at a time, and what its page says of it

select tests.act_as(current_setting('t.one')::uuid);
select public.create_world(gen_random_uuid(), 'First');
select public.create_world(gen_random_uuid(), 'Second');
select public.create_world(gen_random_uuid(), 'Third');
select tests.act_as_postgres();
update public.worlds set updated_at = now() - interval '1 hour' where owner_id = current_setting('t.one')::uuid and name = 'First';
update public.worlds set updated_at = now() - interval '2 hours', deleted_at = now()
where owner_id = current_setting('t.one')::uuid and name = 'Second';
update public.profiles set last_seen_at = now() - interval '5 minutes' where id = current_setting('t.one')::uuid;
select tests.act_as_service_role();
select is(
  (select jsonb_build_object('total', w -> 'total', 'names', jsonb_path_query_array(w, '$.items[*].name'))
   from public.admin_account_worlds(current_setting('t.one')::uuid, 2, 0) w),
  '{"total": 3, "names": ["Third", "First"]}'::jsonb,
  'an account''s worlds come the last edited first, a page at a time'
);
select is(
  (select jsonb_build_object('worlds', a -> 'worldCount', 'trash', a -> 'trashCount', 'seen', (a ->> 'lastSeenAt') is not null,
                             'karma', a -> 'karma', 'founder', a -> 'founder')
   from public.admin_account(current_setting('t.one')::uuid) a),
  '{"worlds": 3, "trash": 1, "seen": true, "karma": 0, "founder": false}'::jsonb,
  'its page counts the worlds it owns and those in the trash, and says when it was seen, its karma and whether it is a founder'
);

-- The flags' queue: each world's newest flags, and how many are open

select tests.act_as_postgres();
select set_config('t.flagged', (select id::text from public.worlds where owner_id = current_setting('t.one')::uuid and name = 'Third'), true);
update public.worlds set visibility = 'listed', listed_at = now() where id = current_setting('t.flagged')::uuid;
insert into public.reports (world_id, kind, reporter_id, details, created_at)
select current_setting('t.flagged')::uuid, 'spam', tests.create_user(null), jsonb_build_object('note', 'flag ' || n),
       now() + make_interval(secs => n)
from generate_series(1, 12) n;
select tests.act_as_service_role();
select is(
  (select jsonb_build_object('open', w -> 'flagCount', 'shown', jsonb_array_length(w -> 'flags'), 'newest', w #>> '{flags,0,note}')
   from jsonb_array_elements(public.admin_flagged(current_setting('t.page_max')::integer, 0) -> 'items') w
   where w ->> 'id' = current_setting('t.flagged')),
  '{"open": 12, "shown": 10, "newest": "flag 12"}'::jsonb,
  'a flagged world shows its newest flags, as many as the queue shows, and how many are open'
);

-- Takedowns and batches, the latest first

select set_config('t.taken_before', (public.admin_taken_down(0, 0) ->> 'total'), true);
select public.admin_take_down(current_setting('t.flagged')::uuid, gen_random_uuid(), 'Spam', 'policy');
select is(
  (select jsonb_build_object('more', (t ->> 'total')::integer - current_setting('t.taken_before')::integer,
                             'first', t #>> '{items,0,id}')
   from public.admin_taken_down(1, 0) t),
  jsonb_build_object('more', 1, 'first', current_setting('t.flagged')),
  'a world taken down is counted and listed first'
);
select set_config('t.batch', 'Batch ' || current_setting('t.tag'), true);
select public.admin_make_codes(gen_random_uuid(), current_setting('t.batch'), null, 'regular', 30, null, 3);
select is(
  (select (b #> '{items,0}') - 'madeAt'::text - 'expiresAt'::text from public.admin_batches(1, 0) b),
  jsonb_build_object('batch', current_setting('t.batch'), 'tier', 'regular', 'days', 30, 'made', 3, 'redeemed', 0),
  'the newest batch is listed first, with how many of its codes are redeemed'
);

-- The stats: founders, the largest worlds, the most karma

select set_config('t.stats_before', public.admin_stats(30)::text, true);
select tests.act_as_postgres();
insert into public.entitlements (user_id, source, source_ref, product, tier, ends_at) values
  (current_setting('t.one')::uuid, 'purchase', 'cs_' || gen_random_uuid(), 'founder_lifetime', 'ultimate', null),
  (current_setting('t.three')::uuid, 'purchase', 'cs_' || gen_random_uuid(), 'founder_lifetime', 'ultimate', now() - interval '1 second');
insert into public.entitlements (user_id, source, product, tier, reason, granted_by)
values (current_setting('t.three')::uuid, 'grant', 'founder_lifetime', 'ultimate', 'A tester', gen_random_uuid());
update public.worlds set doc_bytes = 15999999 where id = current_setting('t.flagged')::uuid;
select set_config('t.voted', (select id::text from public.worlds where owner_id = current_setting('t.one')::uuid and name = 'First'), true);
update public.worlds set visibility = 'listed', listed_at = now() where id = current_setting('t.voted')::uuid;
insert into public.world_votes (world_id, user_id)
select current_setting('t.voted')::uuid, tests.create_user(null) from generate_series(1, 40);
select tests.act_as_service_role();
select is(
  (select jsonb_build_object(
     'sold', (s ->> 'foundersSold')::integer - (current_setting('t.stats_before')::jsonb ->> 'foundersSold')::integer,
     'granted', (s ->> 'foundersGranted')::integer - (current_setting('t.stats_before')::jsonb ->> 'foundersGranted')::integer,
     'places', s -> 'founderPlaces')
   from public.admin_stats(30) s),
  '{"sold": 1, "granted": 1, "places": 200}'::jsonb,
  'the stats count founder places sold and not refunded, and those granted, apart'
);
select is(
  (select jsonb_build_object('largest', s #>> '{largestWorlds,0,id}', 'karma', (s #> '{mostKarma,0}') - 'email'::text - 'name'::text)
   from public.admin_stats(30) s),
  jsonb_build_object('largest', current_setting('t.flagged'), 'karma', jsonb_build_object('id', current_setting('t.one'), 'karma', 40)),
  'and list the largest worlds and the accounts with the most karma, the largest first'
);

select * from finish();
rollback;
