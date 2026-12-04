// Redeeming a grant code (PLAN D88), for someone signed in.

import { env } from 'cloudflare:workers';
import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { REDEEM_MESSAGES } from '#lib/account/codes.js';
import { redeemFor } from '#lib/server/codes.js';
import { requestSupabase } from '#lib/server/supabase.js';
import type { RequestHandler } from './$types';

const HTTP = { unauthorized: 401, invalid: 422 } as const;
/** Longer than any code made, prefix and all: anything longer is no code. */
const CODE_MAX_LENGTH = 64;

const RedeemSchema = z.object({ code: z.string().trim().min(1).max(CODE_MAX_LENGTH) });

export const POST: RequestHandler = async ({ request, cookies, getClientAddress }) => {
	const supabase = requestSupabase(cookies);
	const { data } = (await supabase?.auth.getClaims()) ?? { data: null };
	const accountId = data?.claims.sub;
	if (!supabase || !accountId) {
		return json({ message: REDEEM_MESSAGES.failed }, { status: HTTP.unauthorized });
	}
	const parsed = RedeemSchema.safeParse(await request.json().catch(() => undefined));
	if (!parsed.success) return json({ message: REDEEM_MESSAGES.nothing }, { status: HTTP.invalid });
	const answer = await redeemFor(
		supabase,
		env.REDEEM_LIMIT,
		{ accountId, address: getClientAddress() },
		parsed.data.code,
	);
	return json(answer.body, { status: answer.status });
};
