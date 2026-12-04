import { describe, expect, it, vi } from 'vitest';
import { signedHeader } from '../../testing/stripe';
import {
	CHECKOUT_OPEN_S,
	createFounderCheckout,
	STRIPE_VERSION,
	verifiedEvent,
	WEBHOOK_TOLERANCE_S,
} from './stripe';

const SECRET = 'whsec_test_secret';
const NOW_MS = Date.parse('2026-12-04T12:00:00Z');
const BODY = JSON.stringify({
	id: 'evt_1',
	type: 'charge.refunded',
	data: { object: { refunded: true } },
});

describe('a webhook event', () => {
	it('is believed where its signature signs this body with the secret, recently', async () => {
		const header = await signedHeader(BODY, SECRET, NOW_MS);
		expect((await verifiedEvent(BODY, header, SECRET, NOW_MS))?.id).toBe('evt_1');
	});

	it('is believed where any one of its signatures checks out, as when Stripe rolls the secret', async () => {
		const header = await signedHeader(BODY, SECRET, NOW_MS);
		const rolled = header.replace('v1=', `v1=${'0'.repeat(64)},v1=`);
		expect(await verifiedEvent(BODY, rolled, SECRET, NOW_MS)).toBeDefined();
	});

	it('is refused with another body, another secret, an old signature or none', async () => {
		const header = await signedHeader(BODY, SECRET, NOW_MS);
		expect(
			await verifiedEvent(BODY.replace('evt_1', 'evt_2'), header, SECRET, NOW_MS),
		).toBeUndefined();
		expect(await verifiedEvent(BODY, header, 'whsec_other', NOW_MS)).toBeUndefined();
		const later = NOW_MS + (WEBHOOK_TOLERANCE_S + 1) * 1000;
		expect(await verifiedEvent(BODY, header, SECRET, later)).toBeUndefined();
		expect(await verifiedEvent(BODY, null, SECRET, NOW_MS)).toBeUndefined();
		expect(await verifiedEvent(BODY, 't=nonsense,v1=zz', SECRET, NOW_MS)).toBeUndefined();
	});
});

describe('a founder’s checkout', () => {
	const checkout = {
		accountId: 'acct-1',
		email: 'ada@example.com',
		successUrl: 'https://mapkiln.test/account?purchase=founder',
		cancelUrl: 'https://mapkiln.test/pricing',
		nowMs: NOW_MS,
	};
	const stripe = () =>
		vi.fn<typeof fetch>(
			async () =>
				new Response(JSON.stringify({ id: 'cs_1', url: 'https://checkout.stripe.test/cs_1' })),
		);

	it('is made for one account, at the founder’s price, closing soon, through Managed Payments', async () => {
		const send = stripe();
		const made = await createFounderCheckout(
			{ secretKey: 'sk_test', founderPrice: 'price_founder', managedPayments: true },
			checkout,
			send,
		);
		expect(made.url).toBe('https://checkout.stripe.test/cs_1');
		const [url, init = {}] = send.mock.calls[0] ?? [];
		expect(url).toBe('https://api.stripe.com/v1/checkout/sessions');
		expect((init.headers as Record<string, string>)['stripe-version']).toBe(STRIPE_VERSION);
		const sent = Object.fromEntries(init.body as URLSearchParams);
		expect(sent).toMatchObject({
			mode: 'payment',
			'line_items[0][price]': 'price_founder',
			'line_items[0][quantity]': '1',
			client_reference_id: 'acct-1',
			customer_email: 'ada@example.com',
			'metadata[product]': 'founder_lifetime',
			allow_promotion_codes: 'true',
			'managed_payments[enabled]': 'true',
			expires_at: String(NOW_MS / 1000 + CHECKOUT_OPEN_S),
		});
		expect(sent).not.toHaveProperty('automatic_tax[enabled]');
	});

	it('collects tax with Stripe Tax where Managed Payments is off, and says when Stripe refuses', async () => {
		const send = stripe();
		await createFounderCheckout(
			{ secretKey: 'sk_test', founderPrice: 'price_founder', managedPayments: false },
			checkout,
			send,
		);
		const sent = Object.fromEntries(send.mock.calls[0]?.[1]?.body as URLSearchParams);
		expect(sent['automatic_tax[enabled]']).toBe('true');
		expect(sent).not.toHaveProperty('managed_payments[enabled]');
		const refusing = vi.fn<typeof fetch>(async () => new Response('{}', { status: 400 }));
		await expect(
			createFounderCheckout(
				{ secretKey: 'sk_test', founderPrice: 'price_founder', managedPayments: true },
				checkout,
				refusing,
			),
		).rejects.toThrow();
	});
});
