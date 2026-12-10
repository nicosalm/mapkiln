-- The worlds a sitemap names (PLAN D94): those listed in the gallery and no other, each with
-- when it last changed, the latest listed first, a page at a time. A world open to its link, a
-- private one, one in the trash and one whose owner is suspended are in no sitemap.

create function private.sitemap_page_max()
returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 1000 $$;

create function public.sitemap_worlds(p_limit integer, p_offset integer)
returns table (id uuid, changed_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select c.id, w.updated_at
  from private.gallery_cards c
  join public.worlds w on w.id = c.id
  order by c.listed_at desc, c.id
  limit least(greatest(p_limit, 0), private.sitemap_page_max())
  offset greatest(p_offset, 0);
$$;
revoke execute on function public.sitemap_worlds(integer, integer) from public;
grant execute on function public.sitemap_worlds(integer, integer) to anon, authenticated;
