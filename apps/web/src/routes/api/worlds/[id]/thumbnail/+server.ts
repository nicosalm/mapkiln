// A world's owner sends its newest picture as the world's thumbnail (PLAN D70, D101).

import { env } from 'cloudflare:workers';
import { declaresAtMost, FORM_OVERHEAD_BYTES, TOO_LARGE } from '#lib/server/body.js';
import { requestSupabase } from '#lib/server/supabase.js';
import { readUpload, storeThumbnail } from '#lib/server/thumbnails.js';
import { THUMBNAIL, THUMBNAIL_SCHEMES } from '#lib/worlds/thumbnails.js';
import type { RequestHandler } from './$types';

const HTTP = { noContent: 204, notFound: 404, forbidden: 403, invalid: 422 } as const;
const UPLOAD_MAX_BYTES = THUMBNAIL_SCHEMES.length * THUMBNAIL.maxBytes + FORM_OVERHEAD_BYTES;

export const PUT: RequestHandler = async ({ request, params, cookies }) => {
	const supabase = requestSupabase(cookies);
	if (!supabase || !env.BLOBS) return new Response(null, { status: HTTP.notFound });
	if (!declaresAtMost(request, UPLOAD_MAX_BYTES)) return new Response(null, { status: TOO_LARGE });
	const upload = await readUpload(await request.formData().catch(() => new FormData()));
	if (!upload) return new Response(null, { status: HTTP.invalid });
	const stored = await storeThumbnail(env.BLOBS, supabase, params.id, upload);
	return new Response(null, { status: stored ? HTTP.noContent : HTTP.forbidden });
};
