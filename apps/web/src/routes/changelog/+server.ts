// The changelog's old address, which the preview served as a page: it leads to the repository's
// releases, where the changelog is kept.
import { CHANGELOG_URL } from '#lib/components/site/site.js';
import type { RequestHandler } from './$types';

const MOVED_PERMANENTLY = 308;

export const GET: RequestHandler = () =>
	new Response(null, { status: MOVED_PERMANENTLY, headers: { location: CHANGELOG_URL } });
