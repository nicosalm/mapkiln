-- Cards are asked for five a minute, where it was five every ten minutes, so the gallery keeps up
-- with ten times as many worlds being changed, and no more browsers start at once than before. The
-- Worker answers before it draws, so a request for a card waits no longer than any other.

-- How many times in a row a world's card was asked for and none came. A world that cannot be drawn
-- as it stands is asked for less and less often, and then not until it changes.
alter table public.worlds add column card_misses smallint not null default 0;

-- How long a world that goes on changing waits before its card is asked for again.
create function private.card_redraw_interval() returns interval
language sql immutable parallel safe set search_path = ''
as $$ select interval '10 minutes' $$;

-- The misses in a row after which a world waits until it changes.
create function private.card_misses_max() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 6 $$;

-- A card is not kept to be told again, as other messages are (`private.tell_worker`): one that does
-- not come is asked for again here.
create or replace function private.ask_for_card(p_world_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  fresh text := private.new_token();
begin
  if private.send_to_worker('/world/' || p_world_id || '/card', jsonb_build_object('token', fresh)) is null then
    return;
  end if;
  delete from public.card_tokens where expires_at <= now();
  insert into public.card_tokens (token, world_id, asked_at, expires_at)
  values (fresh, p_world_id, now(), now() + make_interval(mins => private.card_token_minutes()));
  update public.worlds
  set card_asked_at = now(),
      card_misses = case
        when card_asked_at is null or card_drawn_at >= card_asked_at then 0
        else least(card_misses + 1, private.card_misses_max())
      end
  where id = p_world_id;
end;
$$;

-- The public worlds whose cards are out of date, a few at a time. Each waits after its card was
-- last asked for, and twice as long after each time that none came.
create or replace function private.ask_for_cards()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.ask_for_card(w.id)
  from (
    select w.id
    from public.worlds w
    where w.visibility <> 'private' and w.deleted_at is null
      and (w.card_drawn_at is null or w.card_drawn_at < w.updated_at)
      and (w.card_asked_at is null
           or (w.card_asked_at < now() - private.card_redraw_interval() * (2 ^ w.card_misses)
               and (w.card_misses < private.card_misses_max() or w.card_asked_at < w.updated_at)))
    order by w.updated_at
    limit private.cards_per_run()
  ) w;
end;
$$;
drop function private.card_draw_timeout_ms();
drop function private.card_retry_interval();

select cron.schedule('ask-for-cards', '* * * * *', 'select private.ask_for_cards()');
