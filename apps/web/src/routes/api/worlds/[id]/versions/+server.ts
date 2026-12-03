// Someone who may edit a world keeps a version of it, by name or before they restore another
// (DATA_MODEL §8), from the state their browser holds.

import { env } from 'cloudflare:workers';
import { json } from '@sveltejs/kit';
import { requestSupabase } from '#lib/server/supabase.js';
import { readVersionUpload, storeVersion } from '#lib/server/versions.js';
import { TOO_MANY_VERSIONS } from '#lib/worlds/versions.js';
import type { RequestHandler } from './$types';

const HTTP = { notFound: 404, forbidden: 403, invalid: 422 } as const;

export const POST: RequestHandler = async ({ request, params, cookies }) => {
	const supabase = requestSupabase(cookies);
	if (!supabase || !env.BLOBS) return new Response(null, { status: HTTP.notFound });
	const upload = await readVersionUpload(await request.formData().catch(() => new FormData()));
	if (!upload) return new Response(null, { status: HTTP.invalid });
	const stored = await storeVersion(env.BLOBS, supabase, params.id, upload);
	if (stored === 'limit') return new Response(null, { status: TOO_MANY_VERSIONS });
	if (stored === 'forbidden') return new Response(null, { status: HTTP.forbidden });
	return json(stored);
};
