// The robots file (PLAN D94), written for the address it is asked at: only the site's own names
// the sitemap.

import { robotsTxt } from '#lib/server/sitemap.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url }) =>
	new Response(robotsTxt(url), { headers: { 'content-type': 'text/plain; charset=utf-8' } });
