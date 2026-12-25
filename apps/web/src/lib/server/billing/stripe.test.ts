import { describe, expect, it, vi } from 'vitest';
import { signedHeader } from '../../testing/stripe';
import {
	CHECKOUT_REUSE_MS,
	cancelSubscription,
	createPortalSession,
	createSupporterCheckout,
	retrieveSubscription,
	STRIPE_VERSION,
	type StripeSettings,
	subscriptionsPaidBy,
	verifiedEvent,
	WEBHOOK_TOLERANCE_S,
} from './stripe';

const SECRET = 'whsec_test_secret';
const NOW_MS = Date.parse('2026-12-19T12:00:00Z');
const MS_PER_S = 1000;
const BODY = JSON.stringify({
	id: 'evt_1',
	type: 'customer.subscription.updated',
	data: { object: { id: 'sub_1' } },
});

const SETTINGS: StripeSettings = {
	secretKey: 'sk_test',
	prices: { month: 'price_month', year: 'price_year' },
	managedPayments: true,
};

const answering = (body: unknown, status = 200) =>
	vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));

const sentOf = (send: ReturnType<typeof answering>) =>
	Object.fromEntries(send.mock.calls[0]?.[1]?.body as URLSearchParams);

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
		const later = NOW_MS + (WEBHOOK_TOLERANCE_S + 1) * MS_PER_S;
		expect(await verifiedEvent(BODY, header, SECRET, later)).toBeUndefined();
		expect(await verifiedEvent(BODY, null, SECRET, NOW_MS)).toBeUndefined();
		expect(await verifiedEvent(BODY, 't=nonsense,v1=zz', SECRET, NOW_MS)).toBeUndefined();
	});
});

describe('a Supporter checkout', () => {
	const checkout = {
		accountId: 'acct-1',
		interval: 'year' as const,
		email: 'ada@example.com',
		successUrl: 'https://mapkiln.test/worlds?checkout=done',
		cancelUrl: 'https://mapkiln.test/pricing',
		atMs: NOW_MS,
	};
	const keyOf = (send: ReturnType<typeof answering>, call = 0) =>
		(send.mock.calls[call]?.[1]?.headers as Record<string, string> | undefined)?.[
			'idempotency-key'
		];

	// Regression: a double click or a second tab opened a second checkout, and paying both made
	// two subscriptions.
	it('is the same checkout when asked again soon for the same account and interval', async () => {
		const send = answering({ id: 'cs_1', url: 'https://checkout.stripe.test/cs_1' });
		await createSupporterCheckout(SETTINGS, checkout, send);
		await createSupporterCheckout(SETTINGS, { ...checkout, atMs: NOW_MS + MS_PER_S }, send);
		await createSupporterCheckout(SETTINGS, { ...checkout, interval: 'month' }, send);
		await createSupporterCheckout(SETTINGS, { ...checkout, accountId: 'acct-2' }, send);
		await createSupporterCheckout(
			SETTINGS,
			{ ...checkout, atMs: NOW_MS + CHECKOUT_REUSE_MS },
			send,
		);
		expect(keyOf(send, 0)).toBeTruthy();
		expect(keyOf(send, 1)).toBe(keyOf(send, 0));
		expect(new Set([0, 2, 3, 4].map((call) => keyOf(send, call))).size).toBe(4);
	});

	it('subscribes one account at the interval’s price, the subscription naming it, through Managed Payments', async () => {
		const send = answering({ id: 'cs_1', url: 'https://checkout.stripe.test/cs_1' });
		expect(await createSupporterCheckout(SETTINGS, checkout, send)).toBe(
			'https://checkout.stripe.test/cs_1',
		);
		const [url, init = {}] = send.mock.calls[0] ?? [];
		expect(url).toBe('https://api.stripe.com/v1/checkout/sessions');
		expect((init.headers as Record<string, string>)['stripe-version']).toBe(STRIPE_VERSION);
		const sent = sentOf(send);
		expect(sent).toMatchObject({
			mode: 'subscription',
			'line_items[0][price]': 'price_year',
			'line_items[0][quantity]': '1',
			client_reference_id: 'acct-1',
			'subscription_data[metadata][account]': 'acct-1',
			customer_email: 'ada@example.com',
			allow_promotion_codes: 'true',
			'managed_payments[enabled]': 'true',
		});
		expect(sent).not.toHaveProperty('automatic_tax[enabled]');
		expect(sent).not.toHaveProperty('customer');
	});

	it('finds a returning customer by Stripe’s id, and collects tax with Stripe Tax where Managed Payments is off', async () => {
		const send = answering({ url: 'https://checkout.stripe.test/cs_2' });
		await createSupporterCheckout(
			{ ...SETTINGS, managedPayments: false },
			{ ...checkout, interval: 'month', customer: 'cus_1' },
			send,
		);
		const sent = sentOf(send);
		expect(sent).toMatchObject({
			'line_items[0][price]': 'price_month',
			customer: 'cus_1',
			'automatic_tax[enabled]': 'true',
			'customer_update[address]': 'auto',
		});
		expect(sent).not.toHaveProperty('customer_email');
		expect(sent).not.toHaveProperty('managed_payments[enabled]');
	});

	it('says when Stripe refuses', async () => {
		await expect(createSupporterCheckout(SETTINGS, checkout, answering({}, 400))).rejects.toThrow();
	});
});

describe('the customer portal and a subscription read', () => {
	it('open the portal for the customer, coming back to the account page', async () => {
		const send = answering({ url: 'https://billing.stripe.test/p_1' });
		expect(await createPortalSession(SETTINGS, 'cus_1', 'https://mapkiln.test/account', send)).toBe(
			'https://billing.stripe.test/p_1',
		);
		expect(send.mock.calls[0]?.[0]).toBe('https://api.stripe.com/v1/billing_portal/sessions');
		expect(sentOf(send)).toEqual({ customer: 'cus_1', return_url: 'https://mapkiln.test/account' });
	});

	it('read a subscription by its id', async () => {
		const send = answering({ id: 'sub_1' });
		expect(await retrieveSubscription(SETTINGS, 'sub_1', send)).toEqual({ id: 'sub_1' });
		const [url, init = {}] = send.mock.calls[0] ?? [];
		expect(url).toBe('https://api.stripe.com/v1/subscriptions/sub_1');
		expect(init.method).toBe('GET');
	});
});

describe('money that goes back', () => {
	const invoice = (subscription: string | null) => ({
		parent: subscription ? { subscription_details: { subscription } } : null,
	});

	it('is followed from the payment to the subscriptions it was for, each once', async () => {
		const send = answering({
			data: [
				{ invoice: invoice('sub_1') },
				{ invoice: invoice('sub_1') },
				{ invoice: invoice(null) },
			],
		});
		expect(await subscriptionsPaidBy(SETTINGS, 'pi_1', send)).toEqual(['sub_1']);
		const [address, init = {}] = send.mock.calls[0] ?? [];
		const url = new URL(String(address));
		expect(url.pathname).toBe('/v1/invoice_payments');
		expect(Object.fromEntries(url.searchParams)).toEqual({
			'payment[type]': 'payment_intent',
			'payment[payment_intent]': 'pi_1',
			status: 'paid',
			'expand[]': 'data.invoice',
		});
		expect(init.method).toBe('GET');
		expect(init.body).toBeUndefined();
	});

	it('ends a subscription at once, and gives it back as it then stands', async () => {
		const send = answering({ id: 'sub_1', status: 'canceled' });
		expect(await cancelSubscription(SETTINGS, 'sub_1', send)).toMatchObject({ status: 'canceled' });
		const [url, init = {}] = send.mock.calls[0] ?? [];
		expect(url).toBe('https://api.stripe.com/v1/subscriptions/sub_1');
		expect(init.method).toBe('DELETE');
	});
});
