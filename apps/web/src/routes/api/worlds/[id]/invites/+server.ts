// Inviting someone to a world by email (PLAN D15, D93), as its owner: Postgres makes the invite
// under the inviter's own session, which only an owner may, and this sends it from no-reply.

import { env } from 'cloudflare:workers';
import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { couldNot, TRY_AGAIN } from '#lib/failures.js';
import { declaresAtMost, JSON_MAX_BYTES, TOO_LARGE } from '#lib/server/body.js';
import { inviteEmail } from '#lib/server/email/messages.js';
import { sendAll } from '#lib/server/email/send.js';
import { requestSupabase } from '#lib/server/supabase.js';
import { joinLink } from '#lib/worlds/links.js';
import type { RequestHandler } from './$types';

const InviteSchema = z.object({ email: z.email(), role: z.enum(['editor', 'viewer']) });

const HTTP = {
	noContent: 204,
	notFound: 404,
	forbidden: 403,
	invalid: 422,
	tooMany: 429,
	failed: 500,
} as const;
/** Postgres's errors, by SQLSTATE and the limit a refusal names in its hint, as this route answers them. */
const REFUSALS: Record<string, { status: number; message: string }> = {
	'42501': { status: HTTP.forbidden, message: 'Only the world’s owner invites people.' },
	'54000': {
		status: HTTP.tooMany,
		message: 'This world has reached its limit of pending invites. Cancel one first.',
	},
	'54000 maxEditors': {
		status: HTTP.tooMany,
		message: 'This world has reached your plan’s editor limit. Invite them to view instead.',
	},
	'54000 emailInvites': {
		status: HTTP.tooMany,
		message:
			'You have reached the daily limit for email invites. Share an invite link, or try again tomorrow.',
	},
};
/** Who an invite says it is from when the inviter has no name yet. */
const SOMEONE = 'Someone';
const SEND_FAILED = couldNot('send the invite');

export const POST: RequestHandler = async ({ request, params, cookies, url }) => {
	const supabase = requestSupabase(cookies);
	if (!supabase || !env.EMAIL) return new Response(null, { status: HTTP.notFound });
	if (!declaresAtMost(request, JSON_MAX_BYTES)) return new Response(null, { status: TOO_LARGE });
	const parsed = InviteSchema.safeParse(await request.json().catch(() => undefined));
	if (!parsed.success)
		return json({ message: 'Enter an email address.' }, { status: HTTP.invalid });
	const { email, role } = parsed.data;
	const { data, error } = await supabase.rpc('invite_by_email', {
		p_world_id: params.id,
		p_email: email,
		p_role: role,
	});
	if (error) {
		const refusal = REFUSALS[error.hint ? `${error.code} ${error.hint}` : error.code] ?? {
			status: HTTP.failed,
			message: SEND_FAILED,
		};
		return json({ message: refusal.message }, { status: refusal.status });
	}
	const invite = (data as { token: string; world_name: string; inviter_name: string | null }[])[0];
	if (!invite) return json({ message: SEND_FAILED }, { status: HTTP.failed });
	try {
		await sendAll(env.EMAIL, [
			inviteEmail({
				to: email.trim().toLowerCase(),
				inviterName: invite.inviter_name ?? SOMEONE,
				worldName: invite.world_name,
				role,
				link: joinLink(url.origin, invite.token),
			}),
		]);
	} catch (sendError) {
		console.error('invite email failed', sendError);
		return json(
			{ message: `The invite was created, but the email could not be sent. ${TRY_AGAIN}` },
			{ status: HTTP.failed },
		);
	}
	return new Response(null, { status: HTTP.noContent });
};
