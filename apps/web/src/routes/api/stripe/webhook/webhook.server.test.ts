import { describe, expect, it, vi } from 'vitest';
import { signedHeader } from '#lib/testing/stripe.js';

const SECRET = 'whsec_route_test';
const recorded: unknown[] = [];

vi.mock('#lib/server/billing/config.js', () => ({
	WEBHOOK_SECRET: SECRET,
	stripeSettings: () => ({
		secretKey: 'sk_test',
		prices: { month: 'price_month', year: 'price_year' },
		managedPayments: true,
	}),
}));
vi.mock('#lib/server/admin/service.js', () => ({
	requireService: () => ({
		rpc: async (name: string, args: unknown) => {
			recorded.push({ name, args });
			return { data: 'recorded', error: null };
		},
	}),
}));
vi.mock('#lib/server/billing/stripe.js', async (actual) => ({
	...(await actual<typeof import('#lib/server/billing/stripe.js')>()),
	retrieveSubscription: async (_settings: unknown, id: string) => ({
		id,
		customer: 'cus_1',
		status: 'active',
		start_date: 1_798_000_000,
		cancel_at: null,
		cancel_at_period_end: false,
		ended_at: null,
		metadata: { account: 'acct-1' },
		items: { data: [{ current_period_end: 1_800_000_000 }] },
	}),
}));

const { POST } = await import('./+server');

const BODY = JSON.stringify({
	id: 'evt_1',
	type: 'customer.subscription.created',
	data: { object: { id: 'sub_1' } },
});

const post = (body: string, signature: string) =>
	POST({
		request: new Request('https://mapkiln.test/api/stripe/webhook', {
			method: 'POST',
			headers: { 'stripe-signature': signature, 'content-length': String(body.length) },
			body,
		}),
	} as never);

describe('Stripe’s webhook', () => {
	it('refuses an event its secret did not sign', async () => {
		recorded.length = 0;
		const response = await post(BODY, await signedHeader(BODY, 'whsec_other', Date.now()));
		expect(response.status).toBe(400);
		expect(recorded).toEqual([]);
	});

	it('writes the subscription a signed event is about', async () => {
		recorded.length = 0;
		const response = await post(BODY, await signedHeader(BODY, SECRET, Date.now()));
		expect(await response.json()).toEqual({ outcome: 'recorded' });
		expect(recorded).toEqual([
			{
				name: 'record_subscription',
				args: expect.objectContaining({ p_user: 'acct-1', p_subscription: 'sub_1', p_ends: null }),
			},
		]);
	});
});
