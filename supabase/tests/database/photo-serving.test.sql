-- Which photo the avatar route may serve, and whether an upload may be stored at all (PLAN D54).
-- A photo's address outlives its hiding, so the route asks for the one shown; an upload past the
-- day's changes is refused before anything is stored.
begin;
select plan(7);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select set_config('t.key', 'avatars/' || current_setting('t.ada') || '/AAAAAAAAAAAAAAAAAAAAAA.webp', true);
select tests.act_as(current_setting('t.ada')::uuid);
select is(public.photo_change_left(), true, 'an account may change its photo');
select public.set_photo(current_setting('t.key'));

select tests.act_as_anon();
select is(
  public.photo_shown_key(current_setting('t.ada')::uuid),
  current_setting('t.key'),
  'anyone is given the key of the photo an account shows'
);

select tests.act_as(current_setting('t.ada')::uuid);
select public.show_photo(false);
select tests.act_as_anon();
select is(
  public.photo_shown_key(current_setting('t.ada')::uuid),
  null,
  'and none once it is hidden, though the photo is kept'
);

select tests.act_as(current_setting('t.ada')::uuid);
select public.show_photo(true);
select public.remove_photo();
select tests.act_as_anon();
select is(public.photo_shown_key(current_setting('t.ada')::uuid), null, 'or removed');

select tests.act_as(current_setting('t.ada')::uuid);
select lives_ok(
  $$ do $do$ begin
    for change in 2 .. private.photo_changes_per_day() loop
      perform public.set_photo('avatars/' || current_setting('t.ada') || '/' || lpad(change::text, 22, 'B') || '.webp');
    end loop;
  end $do$ $$,
  'it changes its photo as often as a day allows'
);
select is(public.photo_change_left(), false, 'after which no change is left');
select tests.act_as_anon();
select throws_ok($$ select public.photo_change_left() $$, '42501', null, 'which only an account asks of itself');

select * from finish();
rollback;
