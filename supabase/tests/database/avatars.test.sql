begin;
select plan(10);

select set_config('t.ada', tests.create_user('Ada')::text, true);

create function pg_temp.link(provider text, photo text) returns void language sql as $$
  insert into auth.identities (provider_id, user_id, identity_data, provider)
  values (gen_random_uuid()::text, current_setting('t.ada')::uuid,
          case when photo is null then '{}'::jsonb else jsonb_build_object('avatar_url', photo) end, provider);
$$;
create function pg_temp.rephoto(provider text, photo text) returns void language sql as $$
  update auth.identities set identity_data = jsonb_build_object('picture', photo)
  where user_id = current_setting('t.ada')::uuid and identities.provider = rephoto.provider;
$$;
create function pg_temp.avatar() returns table (url text, source text, hidden boolean) language sql as $$
  select avatar_url, avatar_source, avatar_hidden from public.profiles where id = current_setting('t.ada')::uuid;
$$;

select pg_temp.link('email', null);
select results_eq(
  'select * from pg_temp.avatar()',
  $$ values (null::text, null::text, false) $$,
  'a way that gives no photo leaves the avatar as initials'
);

select pg_temp.link('google', 'https://photos.test/google.png');
select results_eq(
  'select * from pg_temp.avatar()',
  $$ values ('https://photos.test/google.png', 'google', false) $$,
  'the first way that brings a photo gives it, even linked later'
);

select pg_temp.link('github', 'https://photos.test/github.png');
select is((select url from pg_temp.avatar()), 'https://photos.test/google.png', 'another way linked later leaves the chosen photo');

select tests.act_as(current_setting('t.ada')::uuid);
select public.choose_avatar('github');
select results_eq(
  'select * from pg_temp.avatar()',
  $$ values ('https://photos.test/github.png', 'github', false) $$,
  'a person chooses the photo of another way they sign in with'
);

select tests.act_as_postgres();
select pg_temp.rephoto('github', 'https://photos.test/github-new.png');
select pg_temp.rephoto('google', 'https://photos.test/google-new.png');
select is((select url from pg_temp.avatar()), 'https://photos.test/github-new.png', 'the chosen photo follows its provider, and only that one');

select tests.act_as(current_setting('t.ada')::uuid);
select public.choose_avatar('initials');
select tests.act_as_postgres();
select pg_temp.rephoto('github', 'https://photos.test/github-newer.png');
select results_eq(
  'select source, hidden from pg_temp.avatar()',
  $$ values ('initials', true) $$,
  'initials stay chosen as photos change'
);

select tests.act_as(current_setting('t.ada')::uuid);
select throws_ok(
  $$ select public.choose_avatar('apple') $$,
  'P0002', null,
  'no one chooses the photo of a way they do not sign in with'
);
select throws_ok(
  $$ update public.profiles set avatar_hidden = false where id = current_setting('t.ada')::uuid $$,
  '42501', null,
  'initials are chosen only through choose_avatar'
);
select throws_ok(
  $$ update public.profiles set avatar_source = 'github' where id = current_setting('t.ada')::uuid $$,
  '42501', null,
  'nor is the source written directly'
);

select tests.act_as_postgres();
select ok(
  not has_function_privilege('anon', 'public.choose_avatar(text)', 'execute'),
  'someone signed out chooses nothing'
);

select * from finish();
rollback;
