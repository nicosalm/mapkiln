// Reporting an account (PLAN D130), as the person signed in: Postgres records it under their own
// session, counted with their reports of worlds toward a day's limit, and on an account's first
// report waiting for review this tells staff at MODERATION_EMAIL.

import { env } from 'cloudflare:workers';
import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { FLAG_NOTE_MAX_LENGTH } from '#lib/account/limits.js';
import { GALLERY_REFUSALS } from '#lib/gallery/refusals.js';
import { ACCOUNT_REASONS, ACCOUNT_REPORT_KINDS } from '#lib/reports/reports.js';
import { declaresAtMost, JSON_MAX_BYTES, TOO_LARGE } from '#lib/server/body.js';
import { accountReportEmail } from '#lib/server/email/messages.js';
import { sendAll } from '#lib/server/email/send.js';
import { requestSupabase } from '#lib/server/supabase.js';
import { MODERATION_EMAIL } from '$app/env/private';
import type { RequestHandler } from './$types';

const ReportSchema = z.object({
	kind: z.enum(ACCOUNT_REPORT_KINDS),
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
const FAILED = 'The account could not be reported.';
/** Postgres's refusals, by SQLSTATE and the limit a refusal names in its hint, as this route answers them. */
const REFUSALS: Record<string, { status: number; message: string }> = {
	'42501': { status: HTTP.forbidden, message: 'Sign in to report an account.' },
	P0002: { status: HTTP.notFound, message: 'There is no such account.' },
	'22023': { status: HTTP.invalid, message: 'You cannot report your own account.' },
	'23505': { status: HTTP.invalid, message: 'You have reported this account already.' },
	'54000 flags': { status: HTTP.tooMany, message: GALLERY_REFUSALS.flags },
};

export const POST: RequestHandler = async ({ request, params, cookies, url }) => {
	const supabase = requestSupabase(cookies);
	if (!supabase) return new Response(null, { status: HTTP.notFound });
	if (!declaresAtMost(request, JSON_MAX_BYTES)) return new Response(null, { status: TOO_LARGE });
	const parsed = ReportSchema.safeParse(await request.json().catch(() => undefined));
	if (!parsed.success) return json({ message: 'Choose a reason.' }, { status: HTTP.invalid });
	const { kind, note } = parsed.data;
	const { data: firstOf, error } = await supabase.rpc('report_account', {
		p_account: params.id,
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
	if (typeof firstOf === 'string' && MODERATION_EMAIL && env.EMAIL) {
		// The report is recorded whatever becomes of its email: staff see it in the queue regardless.
		try {
			await sendAll(env.EMAIL, [
				accountReportEmail({
					to: MODERATION_EMAIL,
					accountName: `@${firstOf}`,
					kind: ACCOUNT_REASONS[kind].label,
					note,
					reviewLink: `${url.origin}/admin/flags`,
				}),
			]);
		} catch (sendError) {
			console.error('report email failed', sendError);
		}
	}
	return new Response(null, { status: HTTP.noContent });
};
