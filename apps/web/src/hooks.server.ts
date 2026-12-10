// A request to the admin area is checked here, before any load or action of it runs (PLAN D45).
// A page's head is written here, since the pages are drawn in the browser: the page of a world
// listed in the gallery is given the world's name, summary and picture (D94). Every answer leaves
// with the app's security headers, and says it is not to be listed by a search engine unless it
// is a page the sitemap names, at the site's own address.
import type { Handle } from '@sveltejs/kit/hooks';
import { adminAccess } from '#lib/server/admin/access.js';
import { withHead } from '#lib/server/head.js';
import { withHeaders, withSecurityHeaders } from '#lib/server/headers.js';
import { mayBeListed, NOT_LISTED, worldPageOf } from '#lib/server/indexing.js';
import { listedWorld } from '#lib/server/listed-world.js';
import { ADMINS } from '#lib/server/staff.js';
import { anonSupabase, requestSupabase } from '#lib/server/supabase.js';
import { dev } from '$app/env';

const ADMIN_PATH = /^\/admin(\/|$)/;
/** The ways a page is asked for: a world's page is looked up for these alone. */
const PAGE_METHODS = ['GET', 'HEAD'];

export const handle: Handle = async ({ event, resolve }) => {
	const { url } = event;
	if (ADMIN_PATH.test(url.pathname)) {
		event.locals.admin = await adminAccess(requestSupabase(event.cookies), ADMINS);
	}
	const worldId = PAGE_METHODS.includes(event.request.method)
		? worldPageOf(url.pathname)
		: undefined;
	const world = worldId ? await listedWorld(anonSupabase(), worldId) : undefined;
	const response = await resolve(event, {
		transformPageChunk: ({ html }) => withHead(html, url.origin, world),
	});
	// While developing, an editor's preview pane shows the app inside a frame of its own.
	const answer = withSecurityHeaders(response, { framed: dev });
	return mayBeListed(url, world !== undefined) ? answer : withHeaders(answer, NOT_LISTED);
};
