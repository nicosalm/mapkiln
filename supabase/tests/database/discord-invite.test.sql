begin;
select plan(8);

select set_config('t.admin', tests.create_user('Admin')::text, true);

select lives_ok(
  $$ select public.admin_set_discord_invite(current_setting('t.admin')::uuid, 'https://discord.gg/Abc-123') $$,
  'an invite is set'
);
select tests.act_as(current_setting('t.admin')::uuid);
select is(public.discord_invite(), 'https://discord.gg/Abc-123', 'and anyone may read it');
select throws_ok(
  $$ select public.admin_set_discord_invite(current_setting('t.admin')::uuid, 'https://discord.gg/mine') $$,
  '42501', null, 'no one signed in sets it, but through the admin area'
);
select throws_ok($$ select * from public.site_settings $$, '42501', null, 'nor reads the rest of the settings');
select tests.act_as_postgres();

select lives_ok(
  $$ select public.admin_set_discord_invite(null, 'https://discord.com/invite/abc') $$,
  'Discord''s longer address is an invite too'
);
select throws_ok(
  $$ select public.admin_set_discord_invite(null, 'https://example.com/discord.gg/abc') $$,
  '23514', null, 'another site''s address is refused'
);
select throws_ok(
  $$ select public.admin_set_discord_invite(null, 'https://discord.gg@example.com/abc') $$,
  '23514', null, 'and one made to look like Discord''s'
);
select throws_ok(
  $$ select public.admin_set_discord_invite(null, E'https://discord.gg/abc\nx') $$,
  '23514', null, 'and one with more after it'
);

select * from finish();
rollback;
