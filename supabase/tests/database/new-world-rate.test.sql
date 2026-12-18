begin;
select plan(5);

select set_config('t.ada', tests.create_user()::text, true);

select tests.act_as(current_setting('t.ada')::uuid);
select lives_ok(
  $$ do $do$ declare made uuid; begin
    for world in 1 .. private.new_worlds_per_hour() loop
      made := gen_random_uuid();
      perform set_config('t.last', made::text, true);
      perform public.create_world(made, 'World');
      if world < private.new_worlds_per_hour() then
        perform public.trash_world(made);
        perform public.delete_world(made);
      end if;
    end loop;
  end $do$ $$,
  'an account makes as many worlds as an hour allows, deleting all but the last for good'
);
select is(
  tests.hint_of($$ select public.create_world(gen_random_uuid(), 'One more') $$),
  'newWorlds',
  'and is refused one more, those deleted counted, the refusal naming the limit'
);
select lives_ok(
  $$ select public.create_world(current_setting('t.last')::uuid, 'World') $$,
  'a world it made, made again, is still the same world'
);
select lives_ok(
  $$ select public.claim_world(gen_random_uuid(), 'A guest''s') $$,
  'a guest''s world claimed at sign-up is not refused'
);

select tests.act_as_postgres();
update private.rate_counts set window_start = window_start - interval '1 hour'
where user_id = current_setting('t.ada')::uuid and kind = 'newWorlds';
select tests.act_as(current_setting('t.ada')::uuid);
select lives_ok(
  $$ select public.create_world(gen_random_uuid(), 'Next hour') $$,
  'an hour later it makes worlds again'
);

select * from finish();
rollback;
