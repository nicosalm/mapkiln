import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { REDEEM_MESSAGES } from '../account/codes';
import { type Limiter, redeemFor } from './codes';

const WHO = { accountId: 'ada', address: '203.0.113.7' };

function postgres(answer: { data?: unknown; error?: { code: string } }) {
	const rpc = vi.fn(async () => ({ data: answer.data ?? null, error: answer.error ?? null }));
	return { client: { rpc } as unknown as SupabaseClient, rpc };
}

const limiter = (refused: string[] = []): Limiter & { keys: string[] } => {
	const keys: string[] = [];
	return {
		keys,
		limit: async ({ key }) => {
			keys.push(key);
			return { success: !refused.includes(key) };
		},
	};
};

describe('redeeming a code on the server', () => {
	it('holds tries by account and by address before Postgres is asked', async () => {
		const { client, rpc } = postgres({ data: { tier: 'supporter', endsAt: null } });
		const limits = limiter();
		const answer = await redeemFor(client, limits, WHO, 'BETA-AAAA-BBBB-CCCC');
		expect(limits.keys).toEqual(['account:ada', 'address:203.0.113.7']);
		expect(rpc).toHaveBeenCalledWith('redeem_code', { p_code: 'BETA-AAAA-BBBB-CCCC' });
		expect(answer).toEqual({ status: 200, body: { tier: 'supporter', endsAt: null } });
	});

	it('asks Postgres nothing once either limit is reached', async () => {
		for (const refused of ['account:ada', 'address:203.0.113.7']) {
			const { client, rpc } = postgres({ data: {} });
			const answer = await redeemFor(client, limiter([refused]), WHO, 'CODE');
			expect(answer).toEqual({ status: 429, body: { message: REDEEM_MESSAGES.tooFast } });
			expect(rpc).not.toHaveBeenCalled();
		}
	});

	it('says a code redeems nothing, or was redeemed by this account already, apart from a failure', async () => {
		const nothing = await redeemFor(
			postgres({ error: { code: 'P0002' } }).client,
			limiter(),
			WHO,
			'X',
		);
		expect(nothing).toEqual({ status: 404, body: { message: REDEEM_MESSAGES.nothing } });
		const already = await redeemFor(
			postgres({ error: { code: '23505' } }).client,
			limiter(),
			WHO,
			'X',
		);
		expect(already).toEqual({ status: 409, body: { message: REDEEM_MESSAGES.already } });
		const failed = await redeemFor(
			postgres({ error: { code: '57014' } }).client,
			limiter(),
			WHO,
			'X',
		);
		expect(failed).toEqual({ status: 500, body: { message: REDEEM_MESSAGES.failed } });
	});
});
