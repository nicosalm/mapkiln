-- A copyright takedown is tied to the notice an admin acted on (PLAN D92), so the owner's
-- counter-notice, with their name, address and telephone, goes on to that notice's sender alone:
-- never to a notice no one reviewed, sent before the takedown or swept in with it. It goes on once.
begin;
select plan(10);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select set_config('t.admin', gen_random_uuid()::text, true);
select set_config('t.holt', gen_random_uuid()::text, true);
select set_config('t.fen', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.ada')::uuid);
select public.create_world(current_setting('t.holt')::uuid, 'Holt');
select public.create_world(current_setting('t.fen')::uuid, 'Fen');

-- A notice on a world from an address, as the form sends one; its report's id.
create function pg_temp.notify(p_world uuid, p_email text)
returns uuid
language plpgsql
as $$
begin
  perform tests.act_as_anon();
  perform public.file_copyright_notice(
    p_world, 'The Atlas of Holt, 2019.', 'Its coast copies plate 4.', 'Rae Marsh', p_email, null, null, 'Rae Marsh'
  );
  perform tests.act_as_postgres();
  return (select r.id from public.reports r
          where r.world_id = p_world and r.details -> 'notice' ->> 'email' = p_email);
end;
$$;

select set_config('t.real', pg_temp.notify(current_setting('t.holt')::uuid, 'rae@example.com')::text, true);
select set_config('t.junk', pg_temp.notify(current_setting('t.holt')::uuid, 'harvest@example.com')::text, true);
select set_config('t.elsewhere', pg_temp.notify(current_setting('t.fen')::uuid, 'other@example.com')::text, true);
select tests.act_as(current_setting('t.ada')::uuid);

select tests.act_as_service_role();
select throws_ok(
  $$ select public.admin_take_down(current_setting('t.holt')::uuid, current_setting('t.admin')::uuid, 'A notice', 'copyright', null) $$,
  '22023', null,
  'a takedown for copyright names the notice it acts on'
);
select throws_ok(
  $$ select public.admin_take_down(current_setting('t.holt')::uuid, current_setting('t.admin')::uuid, 'A notice', 'copyright',
       current_setting('t.elsewhere')::uuid) $$,
  'P0002', null,
  'which is one waiting on that world'
);
select lives_ok(
  $$ select public.admin_take_down(current_setting('t.holt')::uuid, current_setting('t.admin')::uuid, 'A notice', 'copyright',
       current_setting('t.real')::uuid) $$,
  'an admin takes a world down for the notice they reviewed'
);
select is(
  (select status from public.reports where id = current_setting('t.real')::uuid),
  'taken_down',
  'that notice is tied to the takedown'
);
select is(
  (select status from public.reports where id = current_setting('t.junk')::uuid),
  'open',
  'and another on the world still waits for review'
);

select tests.act_as(current_setting('t.ada')::uuid);
select public.file_counter_notice(current_setting('t.holt')::uuid, 'Ada Lane', '1 Mill Lane, Holt', '555 0100', 'Ada Lane');
select tests.act_as_service_role();
select is(
  public.admin_counter_notice(current_setting('t.holt')::uuid) -> 'claimants',
  jsonb_build_array('rae@example.com'),
  'the counter-notice goes on to the reviewed notice''s sender alone'
);
select is(public.admin_mark_counter_sent(current_setting('t.holt')::uuid), true, 'and is marked sent');
select is(
  public.admin_counter_notice(current_setting('t.holt')::uuid),
  null,
  'after which it is not given to send again'
);

select throws_ok(
  $$ select public.admin_take_down(current_setting('t.fen')::uuid, current_setting('t.admin')::uuid, 'Spam', 'policy',
       current_setting('t.elsewhere')::uuid) $$,
  '22023', null,
  'a takedown for a breach of the terms names no notice'
);

-- The four-argument takedown tied every waiting notice to a copyright takedown: it is gone.
select hasnt_function(
  'public', 'admin_take_down', array['uuid', 'uuid', 'text', 'text'],
  'no takedown is made without naming what it is made from'
);

select * from finish();
rollback;
