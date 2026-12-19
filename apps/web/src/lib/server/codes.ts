// Redeeming a grant code on the server (PLAN D88): a few tries a minute for each account and for
// each address, held by Cloudflare's rate limiter before Postgres is asked, then the code claimed
// and the tier written in one step.

import { REDEEM_MESSAGES } from '../account/codes';
import type { Supabase } from '../supabase/types';

/** Postgres's SQLSTATEs where a code redeems nothing (`no_data_found`), and where this account redeemed it already (`unique_violation`). */
const NOTHING = 'P0002';
const ALREADY = '23505';
const HTTP = { ok: 200, notFound: 404, conflict: 409, tooMany: 429, failed: 500 } as const;

export type Limiter = Pick<RateLimit, 'limit'>;

export interface RedeemAnswer {
	status: number;
	body: { tier?: string; endsAt?: string | null; message?: string };
}

export async function redeemFor(
	supabase: Supabase,
	limiter: Limiter,
	who: { accountId: string; address: string },
	code: string,
): Promise<RedeemAnswer> {
	const limits = await Promise.all([
		limiter.limit({ key: `account:${who.accountId}` }),
		limiter.limit({ key: `address:${who.address}` }),
	]);
	if (limits.some((limit) => !limit.success)) {
		return { status: HTTP.tooMany, body: { message: REDEEM_MESSAGES.tooFast } };
	}
	const { data, error } = await supabase.rpc('redeem_code', { p_code: code });
	if (error?.code === NOTHING) {
		return { status: HTTP.notFound, body: { message: REDEEM_MESSAGES.nothing } };
	}
	if (error?.code === ALREADY) {
		return { status: HTTP.conflict, body: { message: REDEEM_MESSAGES.already } };
	}
	if (error) return { status: HTTP.failed, body: { message: REDEEM_MESSAGES.failed } };
	return { status: HTTP.ok, body: data as RedeemAnswer['body'] };
}
