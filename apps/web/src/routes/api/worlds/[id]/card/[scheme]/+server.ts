// A public world's card in one color scheme, for anyone while the world is public (PLAN D101), and
// so read as no one. Its tag lets a browser that has it be told so once its day is over.

import { env } from 'cloudflare:workers';
import { readCard } from '#lib/server/cards.js';
import { anonSupabase } from '#lib/server/supabase.js';
import { CARD, CARD_SCHEMES } from '#lib/worlds/cards.js';
import type { RequestHandler } from './$types';

const NOT_FOUND = 404;
const DAY_S = 24 * 60 * 60;
/**
 * An address that names the very picture it gets is kept a day: long enough to spare R2 a
 * gallery's worth of reads, short enough that a world made private is soon shown nowhere.
 */
const KEPT = `public, max-age=${DAY_S}`;
const ASKED_AGAIN = 'public, no-cache';

export const GET: RequestHandler = async ({ params, url }) => {
	const supabase = anonSupabase();
	const scheme = CARD_SCHEMES.find((candidate) => candidate === params.scheme);
	if (!supabase || !env.BLOBS || !scheme) return new Response(null, { status: NOT_FOUND });
	const found = await readCard(env.BLOBS, supabase, params.id, scheme);
	if (!found) return new Response(null, { status: NOT_FOUND });
	const named = url.searchParams.get(CARD.versionParam) === String(found.drawnAtMs);
	return new Response(found.body.body, {
		headers: {
			'content-type': CARD.imageType,
			'cache-control': named ? KEPT : ASKED_AGAIN,
			etag: found.body.httpEtag,
		},
	});
};
