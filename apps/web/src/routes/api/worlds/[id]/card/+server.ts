// The render page keeps a public world's card here, with the token Postgres gave its drawing
// (PLAN D101). Nothing else can put a picture on a world's card.

import { env } from 'cloudflare:workers';
import { declaresAtMost, FORM_OVERHEAD_BYTES, TOO_LARGE } from '#lib/server/body.js';
import { storeCard } from '#lib/server/cards.js';
import { readPictures } from '#lib/server/pictures.js';
import { requestSupabase } from '#lib/server/supabase.js';
import { CARD, CARD_SCHEMES } from '#lib/worlds/cards.js';
import type { RequestHandler } from './$types';

const HTTP = { noContent: 204, forbidden: 403, notFound: 404, invalid: 422 } as const;
const UPLOAD_MAX_BYTES = CARD_SCHEMES.length * CARD.maxBytes + FORM_OVERHEAD_BYTES;

export const POST: RequestHandler = async ({ request, params, cookies }) => {
	const supabase = requestSupabase(cookies);
	const token = request.headers.get(CARD.tokenHeader);
	if (!supabase || !env.BLOBS || !token) return new Response(null, { status: HTTP.notFound });
	if (!declaresAtMost(request, UPLOAD_MAX_BYTES)) return new Response(null, { status: TOO_LARGE });
	const form = await request.formData().catch(() => new FormData());
	const pictures = await readPictures(form, CARD_SCHEMES, CARD.maxBytes);
	if (!pictures) return new Response(null, { status: HTTP.invalid });
	const kept = await storeCard(env.BLOBS, supabase, params.id, token, pictures);
	return new Response(null, { status: kept ? HTTP.noContent : HTTP.forbidden });
};
