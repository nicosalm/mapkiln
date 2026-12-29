// A request to the admin area is checked here, before any load or action of it runs (PLAN D45).
// A page's head is written here, since the pages are drawn in the browser: a public page of the
// site is given its own name and summary, and the page of a world that is not private the world's
// name and picture (D116), and a page of the site asks for the faces it is set in, and the data it
// is drawn from, along with itself. What holds for the whole site, a notice or new accounts
// paused, is written into every one. Every answer leaves with the app's security headers, and says it is not
// to be listed by a search engine unless it is a page the sitemap names, at the site's own address.
import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { adminAccess } from '#lib/server/admin/access.js';
import { reportServerError } from '#lib/server/error-reports.js';
import { withHead } from '#lib/server/head.js';
import { withHeaders, withSecurityHeaders } from '#lib/server/headers.js';
import { mayBeListed, NOT_LISTED } from '#lib/server/indexing.js';
import { namedWorld } from '#lib/server/named-world.js';
import { preloaded, preloadTags } from '#lib/server/preload.js';
import { siteStatus } from '#lib/server/site-status-kept.js';
import { ADMINS } from '#lib/server/staff.js';
import { anonSupabase, holdsSession, requestSupabase } from '#lib/server/supabase.js';
import { worldPageOf } from '#lib/worlds/links.js';
import { dev } from '$app/env';

const ADMIN_PATH = /^\/admin(\/|$)/;
/** The ways a page is asked for: a world's page is looked up for these alone. */
const PAGE_METHODS = ['GET', 'HEAD'];

/** Whether a request is for a page, as a browser asks for one, and not for data or a picture. */
const asksForPage = (request: Request) =>
	PAGE_METHODS.includes(request.method) &&
	(request.headers.get('accept') ?? '').includes('text/html');

export const handle: Handle = async ({ event, resolve }) => {
	const { url } = event;
	if (ADMIN_PATH.test(url.pathname)) {
		event.locals.admin = await adminAccess(requestSupabase(event.cookies), ADMINS);
	}
	const worldId = PAGE_METHODS.includes(event.request.method)
		? worldPageOf(url.pathname)
		: undefined;
	// Someone signed in is not kept waiting for it: the page they open is mostly a world of their
	// own, which has no such name, and any other names itself once it is open.
	const signedIn = holdsSession(event.request);
	const world = worldId && !signedIn ? await namedWorld(anonSupabase(), worldId) : undefined;
	const fromCloud = world !== undefined || signedIn;
	if (asksForPage(event.request)) await siteStatus.now();
	const response = await resolve(event, {
		transformPageChunk: ({ html }) =>
			withHead(
				html,
				url,
				world,
				preloadTags(event.route.id, url, { fromCloud }),
				siteStatus.status,
			),
		preload: preloaded,
	});
	// While developing, an editor's preview pane shows the app inside a frame of its own.
	const answer = withSecurityHeaders(response, { framed: dev });
	return mayBeListed(url, world) ? answer : withHeaders(answer, NOT_LISTED);
};

export const handleError: HandleServerError = ({ error, kind, event }) => {
	console.error(error);
	if (kind === 'unknown') reportServerError(error, event.route.id, event.url.hostname);
};
