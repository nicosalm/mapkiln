// A message to support from the site (PLAN D93): held to a few a minute for each account and each
// address, checked against bots where no one is signed in, then emailed. It is kept nowhere else,
// so a message whose email fails is answered as not sent.
import { SITE } from '@map/shared';
import { z } from 'zod';
import type { Supabase } from '../supabase/types';
import { SUPPORT_KINDS, SUPPORT_MESSAGE_MAX_LENGTH, TRY_AGAIN_OR_WRITE } from '../support/support';
import type { Limiter } from './codes';
import { type OutgoingEmail, supportEmail } from './email/messages';

const HTTP = { sent: 204, refused: 403, invalid: 422, tooMany: 429, failed: 500 } as const;
const ROUTE_MAX_LENGTH = 200;
const TOKEN_MAX_LENGTH = 2_048;

const MESSAGES = {
	empty: 'Write a message.',
	email: 'Enter an email address for the reply.',
	tooFast: 'You have sent several messages. Try again in a minute.',
	unchecked: `The security check failed. ${TRY_AGAIN_OR_WRITE}`,
} as const;

const SupportSchema = z.object({
	kind: z.enum(SUPPORT_KINDS),
	message: z.string(MESSAGES.empty).trim().min(1, MESSAGES.empty).max(SUPPORT_MESSAGE_MAX_LENGTH),
	email: z.email(MESSAGES.email).optional(),
	route: z.string().max(ROUTE_MAX_LENGTH).optional(),
	captchaToken: z.string().max(TOKEN_MAX_LENGTH).optional(),
});

export interface Sender {
	/** The account the request's session is of, if any. */
	account?: { id: string; username: string; email?: string };
	address: string;
	browser: string;
	origin: string;
}

/** Who a session is of; no one while it owes its second factor, since Postgres then shows it no profile. */
export async function accountOf(supabase: Supabase | undefined): Promise<Sender['account']> {
	const { data } = (await supabase?.auth.getClaims()) ?? { data: null };
	const id = data?.claims.sub;
	if (!supabase || !id) return undefined;
	const { data: profile } = await supabase
		.from('profiles')
		.select('username')
		.eq('id', id)
		.maybeSingle();
	return profile ? { id, username: profile.username, email: data.claims.email } : undefined;
}

export interface SupportAnswer {
	status: number;
	message?: string;
}

export async function takeSupportMessage(
	body: unknown,
	sender: Sender,
	{
		limiter,
		passesCheck,
		send,
	}: {
		limiter: Limiter;
		/** Whether someone signed out is a person, by the token their browser earned. */
		passesCheck: (token: string | undefined) => Promise<boolean>;
		send: (email: OutgoingEmail) => Promise<void>;
	},
): Promise<SupportAnswer> {
	const parsed = SupportSchema.safeParse(body);
	if (!parsed.success)
		return { status: HTTP.invalid, message: parsed.error.issues[0]?.message ?? TRY_AGAIN_OR_WRITE };
	const { kind, message, route, captchaToken } = parsed.data;
	const { account, address, browser, origin } = sender;
	const replyTo = account?.email || parsed.data.email;
	if (kind === 'contact' && !replyTo) return { status: HTTP.invalid, message: MESSAGES.email };

	const keys = [`address:${address}`, ...(account ? [`account:${account.id}`] : [])];
	const limits = await Promise.all(keys.map((key) => limiter.limit({ key })));
	if (limits.some((limit) => !limit.success))
		return { status: HTTP.tooMany, message: MESSAGES.tooFast };
	if (!account && !(await passesCheck(captchaToken)))
		return { status: HTTP.refused, message: MESSAGES.unchecked };

	try {
		await send(
			supportEmail({
				to: SITE.support,
				kind,
				message,
				username: account?.username,
				replyTo,
				route,
				browser,
				origin,
			}),
		);
	} catch (error) {
		console.error('support email failed', error);
		return { status: HTTP.failed, message: TRY_AGAIN_OR_WRITE };
	}
	return { status: HTTP.sent };
}
