// Grant codes as the person redeeming one meets them (PLAN D88): typed in account settings or
// followed from a /redeem link, and sent through the app's server, which holds tries to a few a
// minute for each account and each address before Postgres claims the code.
import { couldNot } from '../failures';
import type { PaidTier } from './plan';

export const REDEEM_PATH = '/redeem';
export const REDEEM_API = '/api/codes/redeem';

export interface Redeemed {
	tier: PaidTier;
	/** When the tier ends, in ms; none for good. */
	endsAtMs?: number;
}

/** What the server says when a code redeems nothing, was redeemed already, or tries come too fast. */
export const REDEEM_MESSAGES = {
	nothing: 'That code does not work. Check it, or ask whoever gave it to you.',
	already: 'This account has already redeemed that code.',
	tooFast: 'Too many tries. Wait a minute, then try again.',
	failed: couldNot('redeem the code'),
} as const;

/** Redeems a code for the person signed in; what it gave, or why it gave nothing. */
export async function redeemCode(
	code: string,
	send: typeof fetch = fetch,
): Promise<Redeemed | { message: string }> {
	const response = await send(REDEEM_API, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ code }),
	}).catch(() => undefined);
	const body = (await response?.json().catch(() => undefined)) as
		| { tier?: Redeemed['tier']; endsAt?: string | null; message?: string }
		| undefined;
	if (response?.ok && body?.tier) {
		return { tier: body.tier, endsAtMs: body.endsAt ? Date.parse(body.endsAt) : undefined };
	}
	return { message: body?.message ?? REDEEM_MESSAGES.failed };
}
