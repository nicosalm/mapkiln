// Flagging a world in the gallery (PLAN D86, D130), as the person signed in: Postgres records it
// under their own session, at most so many a day, and on a world's first flag waiting for review
// this tells staff at MODERATION_EMAIL, so a world is seen to as soon as anyone flags it.

import { env } from 'cloudflare:workers';
import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { FLAG_NOTE_MAX_LENGTH } from '#lib/account/limits.js';
import { FLAG_KINDS, FLAG_LABELS } from '#lib/gallery/flags.js';
import { GALLERY_REFUSALS } from '#lib/gallery/refusals.js';
import { declaresAtMost, JSON_MAX_BYTES, TOO_LARGE } from '#lib/server/body.js';
import { flagEmail } from '#lib/server/email/messages.js';
import { sendAll } from '#lib/server/email/send.js';
import { requestSupabase } from '#lib/server/supabase.js';
import { MODERATION_EMAIL } from '$app/env/private';
import type { RequestHandler } from './$types';

const FlagSchema = z.object({
	kind: z.enum(FLAG_KINDS),
	note: z.string().max(FLAG_NOTE_MAX_LENGTH).default(''),
});

const HTTP = {
	noContent: 204,
	notFound: 404,
	forbidden: 403,
	invalid: 422,
	tooMany: 429,
	failed: 500,
} as const;
const FAILED = 'The world could not be reported.';
/** Postgres's refusals, by SQLSTATE and the limit a refusal names in its hint, as this route answers them. */
const REFUSALS: Record<string, { status: number; message: string }> = {
	'42501': { status: HTTP.forbidden, message: 'Sign in to report a world.' },
	P0002: { status: HTTP.notFound, message: 'That world is not in the gallery.' },
	'23505': { status: HTTP.invalid, message: 'You have reported this world already.' },
	'54000 flags': { status: HTTP.tooMany, message: GALLERY_REFUSALS.flags },
};

export const POST: RequestHandler = async ({ request, params, cookies, url }) => {
	const supabase = requestSupabase(cookies);
	if (!supabase) return new Response(null, { status: HTTP.notFound });
	if (!declaresAtMost(request, JSON_MAX_BYTES)) return new Response(null, { status: TOO_LARGE });
	const parsed = FlagSchema.safeParse(await request.json().catch(() => undefined));
	if (!parsed.success) return json({ message: 'Choose a reason.' }, { status: HTTP.invalid });
	const { kind, note } = parsed.data;
	const { data: first, error } = await supabase.rpc('flag_world', {
		p_world_id: params.id,
		p_kind: kind,
		p_note: note,
	});
	if (error) {
		const refusal = REFUSALS[error.hint ? `${error.code} ${error.hint}` : error.code] ?? {
			status: HTTP.failed,
			message: FAILED,
		};
		return json({ message: refusal.message }, { status: refusal.status });
	}
	if (first === true && MODERATION_EMAIL && env.EMAIL) {
		// The flag is recorded whatever becomes of its email: staff see it in the queue regardless.
		try {
			const { data: cards } = await supabase.rpc('gallery_card', { p_world_id: params.id });
			const worldName = (cards as { name: string }[] | null)?.[0]?.name ?? 'A world';
			await sendAll(env.EMAIL, [
				flagEmail({
					to: MODERATION_EMAIL,
					worldName,
					kind: FLAG_LABELS[kind],
					note,
					reviewLink: `${url.origin}/admin/flags`,
				}),
			]);
		} catch (sendError) {
			console.error('flag email failed', sendError);
		}
	}
	return new Response(null, { status: HTTP.noContent });
};
