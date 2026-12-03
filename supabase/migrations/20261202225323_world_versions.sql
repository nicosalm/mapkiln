-- Version history (PLAN M6, DATA_MODEL §8): a world as it stood, its state kept in R2 under
-- `versions/<world id>/<version id>` and listed here. The room keeps one each day a world is
-- edited, and one before it migrates a world to a newer schema, writing with the secret key.
-- Whoever may edit a world keeps one by name, and one of the world as it stood before they
-- restore another, through the app's server under their own session. Restoring is an edit the
-- browser makes: nothing here changes a world. Those who may edit a world see its versions.

-- Versions people may keep of one world in a day, so no one fills R2 from a script.
create function private.versions_per_world_per_day() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 100 $$;

create table public.world_versions (
  id uuid primary key,
  world_id uuid not null references public.worlds on delete cascade,
  -- 'daily' and 'migration' are the room's; 'named' and 'restore' are someone's.
  kind text not null check (kind in ('daily', 'named', 'restore', 'migration')),
  name text check (char_length(name) between 1 and private.world_name_max_length()),
  doc_bytes integer not null check (doc_bytes >= 0),
  schema_version integer not null check (schema_version > 0),
  -- Who kept it; none for the room's, or once their account is deleted.
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  check ((kind = 'named') = (name is not null))
);
create index world_versions_world_id_created_at_idx on public.world_versions (world_id, created_at desc);
create index world_versions_created_by_idx on public.world_versions (created_by);

alter table public.world_versions enable row level security;
revoke all on table public.world_versions from anon, authenticated;

-- A world's versions, newest first, with who kept each, for those who may edit it.
create function public.world_history(p_world_id uuid)
returns table (
  id uuid,
  kind text,
  name text,
  doc_bytes integer,
  created_at timestamptz,
  created_by uuid,
  creator_name text,
  creator_avatar_url text,
  creator_avatar_hidden boolean
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if coalesce(private.world_role_of(p_world_id) not in ('owner', 'editor'), true) then
    raise exception 'only those who may edit a world see its versions' using errcode = 'insufficient_privilege';
  end if;
  return query
    select v.id, v.kind, v.name, v.doc_bytes, v.created_at, v.created_by,
           p.display_name::text, p.avatar_url, p.avatar_hidden
    from public.world_versions v
    left join public.profiles p on p.id = v.created_by
    where v.world_id = p_world_id
    order by v.created_at desc, v.id;
end;
$$;
revoke execute on function public.world_history(uuid) from public, anon;
grant execute on function public.world_history(uuid) to authenticated;

-- Lists a version someone keeps, its state already in R2 under the id given: by name, or the
-- world as it stood before they restore another.
create function public.add_world_version(
  p_world_id uuid,
  p_id uuid,
  p_kind text,
  p_name text,
  p_doc_bytes integer,
  p_schema_version integer
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(private.world_role_of(p_world_id) not in ('owner', 'editor'), true) then
    raise exception 'only those who may edit a world keep its versions' using errcode = 'insufficient_privilege';
  end if;
  if p_kind not in ('named', 'restore') then
    raise exception 'the room keeps the other versions' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_world_id::text, 0));
  if (
    select count(*) from public.world_versions
    where world_id = p_world_id and kind in ('named', 'restore')
      and created_at > now() - interval '1 day'
  ) >= private.versions_per_world_per_day() then
    raise exception 'too many versions kept of this world today' using errcode = 'program_limit_exceeded';
  end if;
  insert into public.world_versions (id, world_id, kind, name, doc_bytes, schema_version, created_by)
  values (p_id, p_world_id, p_kind, nullif(btrim(p_name), ''), p_doc_bytes, p_schema_version, (select auth.uid()));
end;
$$;
revoke execute on function public.add_world_version(uuid, uuid, text, text, integer, integer) from public, anon;
grant execute on function public.add_world_version(uuid, uuid, text, text, integer, integer) to authenticated;
