import { describe, expect, it } from 'vitest';
import { REDEEM_API, REDEEM_MESSAGES, redeemCode, redeemHref } from './codes';

const answer = (status: number, body: unknown) =>
	(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('redeeming a code', () => {
	it('gives the tier and its end, or says why not', async () => {
		expect(
			await redeemCode('X', answer(200, { tier: 'supporter', endsAt: '2027-01-02T00:00:00Z' })),
		).toEqual({
			tier: 'supporter',
			endsAtMs: Date.parse('2027-01-02T00:00:00Z'),
		});
		expect(await redeemCode('X', answer(200, { tier: 'supporter', endsAt: null }))).toEqual({
			tier: 'supporter',
			endsAtMs: undefined,
		});
		expect(await redeemCode('X', answer(404, { message: REDEEM_MESSAGES.nothing }))).toEqual({
			message: REDEEM_MESSAGES.nothing,
		});
		const offline = (async () => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
		expect(await redeemCode('X', offline)).toEqual({ message: REDEEM_MESSAGES.failed });
	});

	it('posts to the server, and links a code to its own page', async () => {
		let asked: [string, RequestInit | undefined] | undefined;
		const send = (async (url: string, init?: RequestInit) => {
			asked = [url, init];
			return new Response('{}', { status: 500 });
		}) as unknown as typeof fetch;
		await redeemCode('BETA-AAAA', send);
		expect(asked?.[0]).toBe(REDEEM_API);
		expect(JSON.parse(String(asked?.[1]?.body))).toEqual({ code: 'BETA-AAAA' });
		expect(redeemHref(' beta aaaa ')).toBe('/redeem/beta%20aaaa');
	});
});
