// A world's owner sends its newest picture as the world's thumbnail (PLAN D70, D101).

import { env } from 'cloudflare:workers';
import { requestSupabase } from '#lib/server/supabase.js';
import { readUpload, storeThumbnail } from '#lib/server/thumbnails.js';
import type { RequestHandler } from './$types';

const HTTP = { noContent: 204, notFound: 404, forbidden: 403, invalid: 422 } as const;

export const PUT: RequestHandler = async ({ request, params, cookies }) => {
	const supabase = requestSupabase(cookies);
	if (!supabase || !env.BLOBS) return new Response(null, { status: HTTP.notFound });
	const upload = await readUpload(await request.formData().catch(() => new FormData()));
	if (!upload) return new Response(null, { status: HTTP.invalid });
	const stored = await storeThumbnail(env.BLOBS, supabase, params.id, upload);
	return new Response(null, { status: stored ? HTTP.noContent : HTTP.forbidden });
};
