// Redeeming a grant code on the server (PLAN D88): a few tries a minute for each account and for
// each address, held by Cloudflare's rate limiter before Postgres is asked, then the code claimed
// and the tier written in one step.
import type { SupabaseClient } from '@supabase/supabase-js';
import { REDEEM_MESSAGES } from '../account/codes';

/** Postgres's SQLSTATE where a code redeems nothing (`no_data_found`). */
const NOTHING = 'P0002';
const HTTP = { ok: 200, notFound: 404, tooMany: 429, failed: 500 } as const;

export type Limiter = Pick<RateLimit, 'limit'>;

export interface RedeemAnswer {
	status: number;
	body: { tier?: string; endsAt?: string | null; message?: string };
}

export async function redeemFor(
	supabase: SupabaseClient,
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
	if (error) {
		const nothing = error.code === NOTHING;
		return {
			status: nothing ? HTTP.notFound : HTTP.failed,
			body: { message: nothing ? REDEEM_MESSAGES.nothing : REDEEM_MESSAGES.failed },
		};
	}
	return { status: HTTP.ok, body: data as RedeemAnswer['body'] };
}
