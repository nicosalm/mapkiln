begin;
select plan(27);

select set_config('t.owner', tests.create_user('Owner')::text, true);
select tests.age_account(current_setting('t.owner')::uuid);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select tests.age_account(current_setting('t.bo')::uuid);
select set_config('t.cy', tests.create_user('Cy')::text, true);
select tests.age_account(current_setting('t.cy')::uuid);
select set_config('t.world', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.owner')::uuid);
select public.create_world(current_setting('t.world')::uuid, 'Aldmere');

-- Invite links

select set_config('t.edit_link', (select token from public.invite_links(current_setting('t.world')::uuid) where role = 'editor'), true);
select set_config('t.view_link', (select token from public.invite_links(current_setting('t.world')::uuid) where role = 'viewer'), true);
select ok(
  length(current_setting('t.edit_link')) >= 24 and current_setting('t.edit_link') <> current_setting('t.view_link'),
  'the owner has a long, distinct link for each role'
);
select is(
  (select token from public.invite_links(current_setting('t.world')::uuid) where role = 'editor'),
  current_setting('t.edit_link'),
  'asking again gives the same link, to copy again'
);

select tests.act_as(current_setting('t.bo')::uuid);
select throws_ok(
  $$ select * from public.invite_links(current_setting('t.world')::uuid) $$,
  '42501', null,
  'someone outside the world reads no invite links'
);
select is(public.accept_invite(current_setting('t.edit_link')), current_setting('t.world')::uuid, 'a link names the world it joins');
select is(
  (select role from public.world_members where world_id = current_setting('t.world')::uuid and user_id = current_setting('t.bo')::uuid),
  'editor'::public.world_role,
  'whoever signs in with the edit link joins as an editor'
);
select throws_ok(
  $$ select * from public.invite_links(current_setting('t.world')::uuid) $$,
  '42501', null,
  'an editor reads no invite links'
);
select lives_ok(
  $$ select public.accept_invite(current_setting('t.view_link')) $$,
  'someone in the world may follow another link'
);
select is(
  (select role from public.world_members where world_id = current_setting('t.world')::uuid and user_id = current_setting('t.bo')::uuid),
  'editor'::public.world_role,
  'and keeps the role they had'
);

select tests.act_as(current_setting('t.owner')::uuid);
select public.accept_invite(current_setting('t.view_link'));
select is(
  (select role from public.world_members where world_id = current_setting('t.world')::uuid and user_id = current_setting('t.owner')::uuid),
  'owner'::public.world_role,
  'the owner following a link stays the owner'
);
select set_config('t.new_view_link', public.renew_invite_link(current_setting('t.world')::uuid, 'viewer'), true);

select tests.act_as(current_setting('t.cy')::uuid);
select throws_ok(
  $$ select public.accept_invite(current_setting('t.view_link')) $$,
  'P0002', null,
  'a link made new stops the old one'
);
select public.accept_invite(current_setting('t.new_view_link'));
select is(
  (select count(*)::int from public.world_people(current_setting('t.world')::uuid)),
  3,
  'a member sees everyone in the world'
);
select is(
  (select display_name from public.world_people(current_setting('t.world')::uuid) where user_id = current_setting('t.bo')::uuid),
  'Bo',
  'by name'
);
select tests.act_as_postgres();
update public.profiles set photo_key = 'avatars/' || id || '/BBBBBBBBBBBBBBBBBBBBBB.webp', photo_shown = false where id = current_setting('t.bo')::uuid;
update public.profiles set photo_key = 'avatars/' || id || '/OOOOOOOOOOOOOOOOOOOOOO.webp', photo_shown = true where id = current_setting('t.owner')::uuid;
select tests.act_as(current_setting('t.cy')::uuid);
select results_eq(
  $$ select display_name, photo from public.world_people(current_setting('t.world')::uuid)
     where user_id <> current_setting('t.cy')::uuid order by display_name $$,
  $$ values ('Bo', null::text), ('Owner', 'avatars/' || current_setting('t.owner') || '/OOOOOOOOOOOOOOOOOOOOOO.webp') $$,
  'with the photo each shows, and none of someone who hid theirs'
);

-- Roles and leaving

select throws_ok(
  $$ select public.set_member_role(current_setting('t.world')::uuid, current_setting('t.bo')::uuid, 'viewer') $$,
  '42501', null,
  'only the owner changes roles'
);
select throws_ok(
  $$ select public.remove_member(current_setting('t.world')::uuid, current_setting('t.bo')::uuid) $$,
  '42501', null,
  'only the owner removes someone else'
);

select tests.act_as(current_setting('t.owner')::uuid);
select public.set_member_role(current_setting('t.world')::uuid, current_setting('t.bo')::uuid, 'viewer');
select is(
  (select role from public.world_members where world_id = current_setting('t.world')::uuid and user_id = current_setting('t.bo')::uuid),
  'viewer'::public.world_role,
  'the owner makes an editor a viewer'
);
select throws_ok(
  $$ select public.set_member_role(current_setting('t.world')::uuid, current_setting('t.bo')::uuid, 'owner') $$,
  '42501', null,
  'ownership is not handed over here'
);
select public.remove_member(current_setting('t.world')::uuid, current_setting('t.owner')::uuid);
select isnt_empty(
  $$ select 1 from public.world_members where world_id = current_setting('t.world')::uuid and role = 'owner' $$,
  'the owner cannot be removed'
);
select public.remove_member(current_setting('t.world')::uuid, current_setting('t.bo')::uuid);
select is_empty(
  $$ select 1 from public.world_members where world_id = current_setting('t.world')::uuid and user_id = current_setting('t.bo')::uuid $$,
  'the owner removes someone'
);

select tests.act_as(current_setting('t.cy')::uuid);
select public.remove_member(current_setting('t.world')::uuid, current_setting('t.cy')::uuid);
select is_empty(
  $$ select 1 from public.world_members where world_id = current_setting('t.world')::uuid and user_id = current_setting('t.cy')::uuid $$,
  'anyone may leave'
);

-- The public link

select tests.act_as(current_setting('t.owner')::uuid);
select set_config('t.public', public.set_visibility(current_setting('t.world')::uuid, 'link'), true);
select tests.act_as(current_setting('t.bo')::uuid);
select public.accept_invite(current_setting('t.edit_link'));
select throws_ok(
  $$ select public_token from public.worlds where id = current_setting('t.world')::uuid $$,
  '42501', null,
  'someone in the world reads no public link from its row: the owner alone is shown it'
);
select is(
  (select name::text from public.worlds where id = current_setting('t.world')::uuid),
  'Aldmere',
  'and still reads its name there'
);
select tests.act_as_anon();
select results_eq(
  $$ select id, name from public.public_world(current_setting('t.public')) $$,
  $$ values (current_setting('t.world')::uuid, 'Aldmere') $$,
  'anyone with the public link learns which world it opens'
);

select tests.act_as(current_setting('t.owner')::uuid);
select set_config('t.public_new', public.renew_public_link(current_setting('t.world')::uuid), true);
select tests.act_as_anon();
select is_empty(
  $$ select 1 from public.public_world(current_setting('t.public')) $$,
  'a public link made new stops the old one'
);

select tests.act_as(current_setting('t.owner')::uuid);
select public.set_visibility(current_setting('t.world')::uuid, 'private');
select tests.act_as_anon();
select is_empty(
  $$ select 1 from public.public_world(current_setting('t.public_new')) $$,
  'a private world answers to no link'
);

select tests.act_as(current_setting('t.owner')::uuid);
select public.set_visibility(current_setting('t.world')::uuid, 'link');
select public.trash_world(current_setting('t.world')::uuid);
select tests.act_as_anon();
select is_empty(
  $$ select 1 from public.public_world(current_setting('t.public_new')) $$,
  'nor does one in the trash'
);

select tests.act_as(current_setting('t.bo')::uuid);
select throws_ok(
  $$ select public.accept_invite(current_setting('t.edit_link')) $$,
  'P0002', null,
  'and its invite links take no one'
);

select * from finish();
rollback;
