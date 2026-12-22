// The render page keeps a public world's card here, with the token Postgres gave its drawing
// (PLAN D101). Nothing else can put a picture on a world's card. The names on the map come with
// it: those of a listed world are read for words the gallery should not show, and a match is
// flagged for staff, who are told of a world's first flag (D130).

import { env } from 'cloudflare:workers';
import { FLAG_LABELS } from '#lib/gallery/flags.js';
import { declaresAtMost, FORM_OVERHEAD_BYTES, TOO_LARGE } from '#lib/server/body.js';
import { cardAsked, storeCard } from '#lib/server/cards.js';
import { flagEmail } from '#lib/server/email/messages.js';
import { sendAll } from '#lib/server/email/send.js';
import { readPictures } from '#lib/server/pictures.js';
import { requestSupabase } from '#lib/server/supabase.js';
import { checkListedWorld, namesSent, type WordFlag } from '#lib/server/word-check.js';
import { CARD, CARD_SCHEMES } from '#lib/worlds/cards.js';
import { MODERATION_EMAIL } from '$app/env/private';
import type { RequestHandler } from './$types';

const HTTP = { noContent: 204, forbidden: 403, notFound: 404, invalid: 422 } as const;
const UPLOAD_MAX_BYTES =
	CARD_SCHEMES.length * CARD.maxBytes + CARD.namesMaxBytes + FORM_OVERHEAD_BYTES;

/** Tells staff of a world's first flag waiting for review, as a person's flag does. */
async function tellStaff(flag: WordFlag, origin: string): Promise<void> {
	if (!flag.first || !MODERATION_EMAIL || !env.EMAIL) return;
	try {
		await sendAll(env.EMAIL, [
			flagEmail({
				to: MODERATION_EMAIL,
				worldName: flag.worldName,
				kind: FLAG_LABELS.offensive,
				note: `Word check: ${flag.names.join(', ')}`,
				reviewLink: `${origin}/admin/flags`,
			}),
		]);
	} catch (sendError) {
		console.error('word check email failed', sendError);
	}
}

export const POST: RequestHandler = async ({ request, params, cookies, url }) => {
	const supabase = requestSupabase(cookies);
	const token = request.headers.get(CARD.tokenHeader);
	if (!supabase || !env.BLOBS || !token) return new Response(null, { status: HTTP.notFound });
	if (!declaresAtMost(request, UPLOAD_MAX_BYTES)) return new Response(null, { status: TOO_LARGE });
	const asked = await cardAsked(supabase, params.id, token);
	if (!asked) return new Response(null, { status: HTTP.forbidden });
	const form = await request.formData().catch(() => new FormData());
	const pictures = await readPictures(form, CARD_SCHEMES, CARD.maxBytes);
	if (!pictures) return new Response(null, { status: HTTP.invalid });
	// Before the card is kept, which spends the token the flag is filed with. The card is kept
	// whatever the check finds or fails at: a flag only asks staff to look.
	const names = namesSent(form.get(CARD.namesField));
	const flag = await checkListedWorld(supabase, { worldId: params.id, token, names }).catch(
		(checkError: unknown) => {
			console.error('word check failed', params.id, checkError);
			return undefined;
		},
	);
	if (flag) await tellStaff(flag, url.origin);
	const kept = await storeCard(env.BLOBS, supabase, asked, pictures);
	return new Response(null, { status: kept ? HTTP.noContent : HTTP.forbidden });
};
