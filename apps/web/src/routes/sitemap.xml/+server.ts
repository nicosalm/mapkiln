// The sitemap (PLAN D94): the site's public pages and the page of every world listed in the
// gallery, read as no one. Where the worlds cannot be read it answers that it is unavailable, so
// a crawler asks again and never takes a sitemap without them for the whole of it.

import { sitemapWorlds, sitemapXml } from '#lib/server/sitemap.js';
import { anonSupabase } from '#lib/server/supabase.js';
import type { RequestHandler } from './$types';

const UNAVAILABLE = 503;
const HOUR_S = 60 * 60;
/** A world newly listed is in the sitemap a crawler reads within the hour. */
const KEPT = `public, max-age=${HOUR_S}`;

export const GET: RequestHandler = async ({ url }) => {
	const supabase = anonSupabase();
	try {
		const worlds = supabase ? await sitemapWorlds(supabase) : [];
		return new Response(sitemapXml(url.origin, worlds), {
			headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': KEPT },
		});
	} catch {
		return new Response(null, { status: UNAVAILABLE, headers: { 'retry-after': String(HOUR_S) } });
	}
};
