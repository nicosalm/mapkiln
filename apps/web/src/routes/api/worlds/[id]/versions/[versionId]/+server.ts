// A version's state, for someone who may edit its world, to restore it (DATA_MODEL §8). The
// browser keeps none, though a version never changes: signing out clears what a browser holds of
// the account's worlds (PLAN D122), and cannot reach what it caches.

import { env } from 'cloudflare:workers';
import { requestSupabase } from '#lib/server/supabase.js';
import { readVersion } from '#lib/server/versions.js';
import type { RequestHandler } from './$types';

const NOT_FOUND = 404;

export const GET: RequestHandler = async ({ params, cookies }) => {
	const supabase = requestSupabase(cookies);
	if (!supabase || !env.BLOBS) return new Response(null, { status: NOT_FOUND });
	const found = await readVersion(env.BLOBS, supabase, params.id, params.versionId);
	if (!found) return new Response(null, { status: NOT_FOUND });
	return new Response(found.body, {
		headers: {
			'content-type': 'application/octet-stream',
			'cache-control': 'private, no-store',
		},
	});
};
