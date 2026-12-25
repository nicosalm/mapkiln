// A world's thumbnail in one color scheme, for its owner's worlds page alone (PLAN D101).

import { env } from 'cloudflare:workers';
import { drawnAtOf } from '@map/sync';
import { requestSupabase } from '#lib/server/supabase.js';
import { readThumbnail } from '#lib/server/thumbnails.js';
import { THUMBNAIL, THUMBNAIL_SCHEMES } from '#lib/worlds/thumbnails.js';
import type { RequestHandler } from './$types';

const NOT_FOUND = 404;
const YEAR_S = 365 * 24 * 60 * 60;
/** An address that names the very picture it gets is kept by the browser for good. */
const KEPT = `private, max-age=${YEAR_S}, immutable`;
const ASKED_AGAIN = 'private, no-cache';

export const GET: RequestHandler = async ({ params, cookies, url }) => {
	const supabase = requestSupabase(cookies);
	const scheme = THUMBNAIL_SCHEMES.find((candidate) => candidate === params.scheme);
	if (!supabase || !env.BLOBS || !scheme) return new Response(null, { status: NOT_FOUND });
	const found = await readThumbnail(env.BLOBS, supabase, params.id, scheme);
	if (!found) return new Response(null, { status: NOT_FOUND });
	const named = url.searchParams.get(THUMBNAIL.versionParam) === String(drawnAtOf(found.key));
	return new Response(found.body.body, {
		headers: {
			'content-type': THUMBNAIL.imageType,
			'cache-control': named ? KEPT : ASKED_AGAIN,
			etag: found.body.httpEtag,
		},
	});
};
