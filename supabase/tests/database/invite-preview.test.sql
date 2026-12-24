begin;
select plan(7);

select set_config('t.owner', tests.create_user('Ada Lane')::text, true);
select set_config('t.world', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.owner')::uuid);
select public.create_world(current_setting('t.world')::uuid, 'Aldmere');
select set_config('t.link', (select token from public.invite_links(current_setting('t.world')::uuid) where role = 'editor'), true);
select set_config('t.email', (select token from public.invite_by_email(current_setting('t.world')::uuid, 'bo@example.com', 'viewer')), true);

select tests.act_as_anon();
select results_eq(
  $$ select * from public.invite_preview(current_setting('t.link')) $$,
  $$ values ('Aldmere', 'Ada Lane', 'editor'::public.world_role) $$,
  'an invite link shows a visitor the world, its owner and the role'
);
select results_eq(
  $$ select * from public.invite_preview(current_setting('t.email')) $$,
  $$ values ('Aldmere', 'Ada Lane', 'viewer'::public.world_role) $$,
  'an email invite shows the same'
);
select is_empty($$ select * from public.invite_preview('no-such-token') $$, 'an unknown token shows nothing');
select throws_ok(
  $$ select * from public.world_invites $$,
  '42501', null,
  'a visitor still cannot read the invites themselves'
);

select tests.act_as(current_setting('t.owner')::uuid);
select public.renew_invite_link(current_setting('t.world')::uuid, 'editor');
select tests.act_as_anon();
select is_empty($$ select * from public.invite_preview(current_setting('t.link')) $$, 'a link that was reset shows nothing');

select tests.act_as(current_setting('t.owner')::uuid);
select public.trash_world(current_setting('t.world')::uuid);
select tests.act_as_anon();
select is_empty($$ select * from public.invite_preview(current_setting('t.email')) $$, 'an invite to a world in the trash shows nothing');

select tests.act_as_postgres();
select is(
  (select prosecdef and provolatile = 's' from pg_proc where oid = 'public.invite_preview(text)'::regprocedure),
  true,
  'it only reads'
);

select * from finish();
rollback;
