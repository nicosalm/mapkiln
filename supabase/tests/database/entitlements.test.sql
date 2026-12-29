begin;
select plan(26);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select set_config('t.cy', tests.create_user('Cy')::text, true);
select set_config('t.di', tests.create_user('Di')::text, true);
select set_config('t.admin', gen_random_uuid()::text, true);

-- What an account may do

select tests.act_as(current_setting('t.ada')::uuid);
select is(
  public.my_entitlements(),
  '{"maxWorlds": 3, "maxEditors": 2, "historyDays": 30, "exportPngPx": 4096, "features": []}'::jsonb,
  'an account holds the free tier''s entitlements'
);

select tests.act_as_postgres();
insert into public.entitlements (user_id, source, tier, reason, granted_by)
values (current_setting('t.ada')::uuid, 'grant', 'supporter', 'a tester', current_setting('t.admin')::uuid);
select tests.act_as(current_setting('t.ada')::uuid);
select is(
  public.my_entitlements(),
  '{"maxWorlds": 50, "maxEditors": 10, "historyDays": null, "exportPngPx": 8192, "features": ["commercialUse", "exportSvg"]}'::jsonb,
  'a tier granted raises them to the tier''s, no limit on history'
);

select tests.act_as_postgres();
insert into public.entitlements (user_id, source, grants, reason, granted_by) values
  (current_setting('t.ada')::uuid, 'grant', '{"maxWorlds": 20, "features": ["commercialUse"]}', 'a lower count', current_setting('t.admin')::uuid),
  (current_setting('t.ada')::uuid, 'grant', '{"maxEditors": 40}', 'a school', current_setting('t.admin')::uuid);
insert into public.entitlements (user_id, source, grants, reason, granted_by, ends_at) values
  (current_setting('t.ada')::uuid, 'grant', '{"maxWorlds": null}', 'ended', current_setting('t.admin')::uuid, now() - interval '1 day');
insert into public.entitlements (user_id, source, grants, reason, granted_by, starts_at) values
  (current_setting('t.ada')::uuid, 'grant', '{"maxWorlds": null}', 'not yet', current_setting('t.admin')::uuid, now() + interval '1 day');
select tests.act_as(current_setting('t.ada')::uuid);
select is(
  public.my_entitlements(),
  '{"maxWorlds": 50, "maxEditors": 40, "historyDays": null, "exportPngPx": 8192, "features": ["commercialUse", "exportSvg"]}'::jsonb,
  'the most generous value of each key wins, features combine, and a row ended or not begun adds nothing'
);
select is(
  (select count(*)::integer from public.entitlements),
  5,
  'an account reads its own rows, ended and not begun among them'
);
select throws_ok(
  $$ insert into public.entitlements (user_id, source, tier) values ((select auth.uid()), 'promo', 'supporter') $$,
  '42501', null,
  'and writes none'
);
select throws_ok(
  $$ select * from public.entitlement_config $$,
  '42501', null,
  'config is no one''s to read but the functions'''
);

select tests.act_as(current_setting('t.bo')::uuid);
select is((select count(*)::integer from public.entitlements), 0, 'another account reads none of them');

select tests.act_as_anon();
select throws_ok($$ select public.my_entitlements() $$, '42501', null, 'a visitor has none to ask for');

-- Worlds past the limit

select tests.act_as(current_setting('t.bo')::uuid);
select set_config('t.bo_1', gen_random_uuid()::text, true);
select public.create_world(current_setting('t.bo_1')::uuid, 'One');
select public.create_world(gen_random_uuid(), 'Two');
select public.create_world(gen_random_uuid(), 'Three');
select throws_ok(
  $$ select public.create_world(gen_random_uuid(), 'Four') $$,
  '54000', 'this account has as many cloud worlds as its plan allows',
  'a fourth world is refused on the free tier'
);
select is(
  tests.hint_of($$ select public.create_world(gen_random_uuid(), 'Four') $$),
  'maxWorlds',
  'naming the limit it is at'
);
select lives_ok(
  $$ select public.create_world(current_setting('t.bo_1')::uuid, 'One') $$,
  'the same world made again is no new world'
);
select public.trash_world(current_setting('t.bo_1')::uuid);
select lives_ok(
  $$ select public.create_world(gen_random_uuid(), 'Four') $$,
  'a world in the trash leaves room'
);
select lives_ok(
  $$ select public.restore_world(current_setting('t.bo_1')::uuid) $$,
  'and comes back past the limit'
);
select lives_ok(
  $$ select public.claim_world(gen_random_uuid(), 'A guest''s') $$,
  'a guest''s world is claimed past it'
);
select tests.act_as_postgres();
update public.entitlement_config set config = jsonb_set(config, '{fairUseWorlds}', '5');
select tests.act_as(current_setting('t.bo')::uuid);
select throws_ok(
  $$ select public.claim_world(gen_random_uuid(), 'Another guest''s') $$,
  '54000', null,
  'up to the fair-use number'
);
select tests.act_as_postgres();
select is(private.owned_worlds(current_setting('t.bo')::uuid), 5, 'which counts every world outside the trash');

-- Editors past the owner's limit

select set_config('t.fay', tests.create_user('Fay')::text, true);
select set_config('t.world', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.fay')::uuid);
select public.create_world(current_setting('t.world')::uuid, 'Holt');
select set_config('t.edit_link', (select token from public.invite_links(current_setting('t.world')::uuid) where role = 'editor'), true);
select set_config('t.view_link', (select token from public.invite_links(current_setting('t.world')::uuid) where role = 'viewer'), true);
select tests.act_as(current_setting('t.cy')::uuid);
select public.accept_invite(current_setting('t.edit_link'));
select tests.act_as(current_setting('t.di')::uuid);
select public.accept_invite(current_setting('t.view_link'));
select tests.act_as(current_setting('t.ada')::uuid);
select public.accept_invite(current_setting('t.edit_link'));
select tests.act_as(current_setting('t.fay')::uuid);
select throws_ok(
  $$ select public.set_member_role(current_setting('t.world')::uuid, current_setting('t.di')::uuid, 'editor') $$,
  '54000', 'this world has as many editors as its owner''s plan allows',
  'a viewer is not made a third editor on the free tier'
);
select throws_ok(
  $$ select * from public.invite_by_email(current_setting('t.world')::uuid, 'someone@example.com', 'editor') $$,
  '54000', null,
  'nor asked by email to edit'
);
select lives_ok(
  $$ select * from public.invite_by_email(current_setting('t.world')::uuid, 'someone@example.com', 'viewer') $$,
  'while viewers have no limit'
);
select lives_ok(
  $$ select public.set_member_role(current_setting('t.world')::uuid, current_setting('t.cy')::uuid, 'editor') $$,
  'and an editor is made one again without counting twice'
);
select tests.act_as(tests.create_user('Ed'));
select throws_ok(
  $$ select public.accept_invite(current_setting('t.edit_link')) $$,
  '54000', null,
  'an editor''s link takes no third'
);
select is(
  tests.hint_of($$ select public.accept_invite(current_setting('t.edit_link')) $$),
  'maxEditors',
  'naming the limit it is at'
);
select tests.act_as_postgres();
insert into public.entitlements (user_id, source, tier, reason, granted_by)
values (current_setting('t.fay')::uuid, 'grant', 'supporter', 'a group', current_setting('t.admin')::uuid);
select tests.act_as(current_setting('t.fay')::uuid);
select lives_ok(
  $$ select public.set_member_role(current_setting('t.world')::uuid, current_setting('t.di')::uuid, 'editor') $$,
  'the owner''s tier is what counts'
);

-- The admin audit log

select tests.act_as_postgres();
insert into public.admin_audit_log (actor_id, action, target_type, target_id, reason)
values (current_setting('t.admin')::uuid, 'entitlement.grant', 'user', current_setting('t.bo'), 'a group');
select throws_ok(
  $$ update public.admin_audit_log set reason = 'another' where target_id = current_setting('t.bo') $$,
  '42501', null,
  'the audit log is not rewritten'
);
select throws_ok(
  $$ delete from public.admin_audit_log where target_id = current_setting('t.bo') $$,
  '42501', null,
  'nor cut'
);
select tests.act_as(current_setting('t.bo')::uuid);
select throws_ok($$ select * from public.admin_audit_log $$, '42501', null, 'and no account reads it');

select * from finish();
rollback;
