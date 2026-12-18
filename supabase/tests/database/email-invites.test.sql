begin;
select plan(15);

select set_config('t.owner', tests.create_user('Owner')::text, true);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select set_config('t.cy', tests.create_user('Cy')::text, true);
select set_config('t.world', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.owner')::uuid);
select public.create_world(current_setting('t.world')::uuid, 'Aldmere');

select set_config('t.invite', (
  select token from public.invite_by_email(current_setting('t.world')::uuid, '  ' || upper(tests.email_of(current_setting('t.bo')::uuid)) || ' ', 'editor')
), true);
select results_eq(
  $$ select world_name, inviter_name from public.invite_by_email(current_setting('t.world')::uuid, tests.email_of(current_setting('t.bo')::uuid), 'editor') $$,
  $$ values ('Aldmere', 'Owner') $$,
  'an invite names the world and who sent it, for the email'
);
select set_config('t.invite', (select token from public.invite_by_email(current_setting('t.world')::uuid, tests.email_of(current_setting('t.bo')::uuid), 'editor')), true);
select results_eq(
  $$ select email, role from public.email_invites(current_setting('t.world')::uuid) $$,
  $$ values (tests.email_of(current_setting('t.bo')::uuid), 'editor'::public.world_role) $$,
  'the owner sees one invite per address, its case and spaces folded, inviting again replacing it'
);

select tests.act_as(current_setting('t.cy')::uuid);
select throws_ok(
  $$ select public.invite_by_email(current_setting('t.world')::uuid, 'anyone@example.com', 'viewer') $$,
  '42501', null,
  'only the owner invites by email'
);
select throws_ok(
  $$ select * from public.email_invites(current_setting('t.world')::uuid) $$,
  '42501', null,
  'and only the owner sees who was invited'
);
select throws_ok(
  $$ select public.accept_invite(current_setting('t.invite')) $$,
  '28000', null,
  'an invite sent to one address takes no one signed in with another'
);

select tests.act_as(current_setting('t.bo')::uuid);
select is(public.accept_invite(current_setting('t.invite')), current_setting('t.world')::uuid, 'the one it was sent to joins');
select is(
  (select role from public.world_members where world_id = current_setting('t.world')::uuid and user_id = current_setting('t.bo')::uuid),
  'editor'::public.world_role,
  'in its role'
);
select throws_ok(
  $$ select public.accept_invite(current_setting('t.invite')) $$,
  'P0002', null,
  'an invite taken is gone'
);

select tests.act_as(current_setting('t.owner')::uuid);
select public.invite_by_email(current_setting('t.world')::uuid, 'later@example.com', 'viewer');
select public.cancel_email_invite(current_setting('t.world')::uuid, 'LATER@example.com');
select is_empty(
  $$ select 1 from public.email_invites(current_setting('t.world')::uuid) $$,
  'the owner cancels an invite'
);

select tests.act_as_postgres();
insert into public.world_email_invites (world_id, email, role, token)
select current_setting('t.world')::uuid, 'guest' || n || '@example.com', 'viewer', 'bulk-' || n || '-' || gen_random_uuid()
from generate_series(1, private.email_invites_per_world()) n;
select tests.act_as(current_setting('t.owner')::uuid);
select throws_ok(
  $$ select public.invite_by_email(current_setting('t.world')::uuid, 'one-more@example.com', 'viewer') $$,
  '54000', null,
  'a world holds no more invites waiting than its limit'
);
select lives_ok(
  $$ select public.invite_by_email(current_setting('t.world')::uuid, 'guest1@example.com', 'editor') $$,
  'though one already waiting may be sent again'
);

-- A day's invites by email, counted for the account whatever world they are for.
select set_config('t.sender', tests.create_user('Sender')::text, true);
select set_config('t.sent_from', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.sender')::uuid);
select public.create_world(current_setting('t.sent_from')::uuid, 'Holt');
select tests.act_as_postgres();
insert into private.rate_counts (user_id, kind, window_start, count)
values (current_setting('t.sender')::uuid, 'emailInvites', date_trunc('day', now(), 'UTC'), private.email_invites_per_day() - 1);
select tests.act_as(current_setting('t.sender')::uuid);
select lives_ok(
  $$ select public.invite_by_email(current_setting('t.sent_from')::uuid, 'last-today@example.com', 'viewer') $$,
  'an account sends invites up to its day''s limit'
);
select is(
  tests.hint_of($$ select public.invite_by_email(current_setting('t.sent_from')::uuid, 'past-limit@example.com', 'viewer') $$),
  'emailInvites',
  'and no more that day, the refusal naming the limit'
);
select public.cancel_email_invite(current_setting('t.sent_from')::uuid, 'last-today@example.com');
select is(
  tests.hint_of($$ select public.invite_by_email(current_setting('t.sent_from')::uuid, 'last-today@example.com', 'viewer') $$),
  'emailInvites',
  'cancelling one gives none back'
);
select tests.act_as_postgres();
update private.rate_counts set window_start = window_start - interval '1 day'
where user_id = current_setting('t.sender')::uuid and kind = 'emailInvites';
select tests.act_as(current_setting('t.sender')::uuid);
select lives_ok(
  $$ select public.invite_by_email(current_setting('t.sent_from')::uuid, 'next-day@example.com', 'viewer') $$,
  'the next day it sends again'
);

select * from finish();
rollback;
