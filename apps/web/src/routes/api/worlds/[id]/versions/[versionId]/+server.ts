// A version's state, for someone who may edit its world, to restore it (DATA_MODEL §8). A
// version never changes, so the browser keeps what it read.

import { env } from 'cloudflare:workers';
import { requestSupabase } from '#lib/server/supabase.js';
import { readVersion } from '#lib/server/versions.js';
import type { RequestHandler } from './$types';

const NOT_FOUND = 404;
const YEAR_S = 365 * 24 * 60 * 60;

export const GET: RequestHandler = async ({ params, cookies }) => {
	const supabase = requestSupabase(cookies);
	if (!supabase || !env.BLOBS) return new Response(null, { status: NOT_FOUND });
	const found = await readVersion(env.BLOBS, supabase, params.id, params.versionId);
	if (!found) return new Response(null, { status: NOT_FOUND });
	return new Response(found.body, {
		headers: {
			'content-type': 'application/octet-stream',
			'cache-control': `private, max-age=${YEAR_S}, immutable`,
		},
	});
};
