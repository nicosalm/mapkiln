// Stripe over its REST API (PLAN D87), as much as Supporter needs: a Checkout Session for a
// subscription, a session of the customer portal, a subscription read afresh, and the events the
// webhook is sent, believed only once their signature checks out.
import { z } from 'zod';
import type { Interval } from '../../billing/supporter';

/** Every request asks for this API version: Managed Payments needs it or a later one. */
export const STRIPE_VERSION = '2025-03-31.basil';
const STRIPE_API = 'https://api.stripe.com/v1';
/** How old an event's signature may be, against replays: Stripe's own default. */
export const WEBHOOK_TOLERANCE_S = 300;
const MS_PER_S = 1000;

export interface StripeSettings {
	secretKey: string;
	/** Supporter's price for each interval, by its Stripe id: the amounts live in Stripe alone. */
	prices: Record<Interval, string>;
	/** Stripe as the merchant of record, collecting tax itself; else Checkout with Stripe Tax. */
	managedPayments: boolean;
}

/** Calls Stripe and gives its answer, or throws with the status where it refuses. */
async function call(
	settings: StripeSettings,
	path: string,
	params: URLSearchParams | undefined,
	send: typeof fetch,
	idempotencyKey?: string,
): Promise<unknown> {
	const response = await send(`${STRIPE_API}${path}`, {
		method: params ? 'POST' : 'GET',
		headers: {
			authorization: `Bearer ${settings.secretKey}`,
			'stripe-version': STRIPE_VERSION,
			...(params ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
			...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
		},
		body: params,
	});
	const body: unknown = await response.json().catch(() => undefined);
	if (!response.ok) throw new Error(`Stripe refused ${path} (${response.status})`);
	return body;
}

export interface SupporterCheckout {
	accountId: string;
	interval: Interval;
	/** The account's Stripe customer, where it has been one; else its email for the new one. */
	customer?: string;
	email?: string;
	/** Where the buyer comes back to, having paid or not. */
	successUrl: string;
	cancelUrl: string;
	/** When it is asked for, which window of reuse it falls in. */
	atMs: number;
}

/**
 * How long a checkout asked for again, for the same account and interval, is the one already
 * open: a double click or a second tab would otherwise open a second, and paying both makes two
 * subscriptions. Stripe answers a repeated idempotency key with the session it made first.
 */
export const CHECKOUT_REUSE_MS = 10 * 60 * 1000;

const PageSchema = z.object({ url: z.string() });

/** A Checkout Session subscribing one account to Supporter; its page's address. */
export async function createSupporterCheckout(
	settings: StripeSettings,
	checkout: SupporterCheckout,
	send: typeof fetch = fetch,
): Promise<string> {
	const params = new URLSearchParams({
		mode: 'subscription',
		'line_items[0][price]': settings.prices[checkout.interval],
		'line_items[0][quantity]': '1',
		client_reference_id: checkout.accountId,
		// The subscription names its account, so every event about it finds the account.
		'subscription_data[metadata][account]': checkout.accountId,
		success_url: checkout.successUrl,
		cancel_url: checkout.cancelUrl,
		allow_promotion_codes: 'true',
	});
	if (checkout.customer) params.set('customer', checkout.customer);
	else if (checkout.email) params.set('customer_email', checkout.email);
	if (settings.managedPayments) {
		params.set('managed_payments[enabled]', 'true');
	} else {
		params.set('automatic_tax[enabled]', 'true');
		// Stripe Tax reads a returning customer's address, which Checkout then asks for.
		if (checkout.customer) params.set('customer_update[address]', 'auto');
	}
	const window = Math.floor(checkout.atMs / CHECKOUT_REUSE_MS);
	const key = `supporter-checkout:${checkout.accountId}:${checkout.interval}:${window}`;
	return PageSchema.parse(await call(settings, '/checkout/sessions', params, send, key)).url;
}

/** A session of Stripe's customer portal for the customer; its page's address. */
export async function createPortalSession(
	settings: StripeSettings,
	customer: string,
	returnUrl: string,
	send: typeof fetch = fetch,
): Promise<string> {
	const params = new URLSearchParams({ customer, return_url: returnUrl });
	return PageSchema.parse(await call(settings, '/billing_portal/sessions', params, send)).url;
}

/** A subscription as Stripe holds it now. */
export function retrieveSubscription(
	settings: StripeSettings,
	id: string,
	send: typeof fetch = fetch,
): Promise<unknown> {
	return call(settings, `/subscriptions/${encodeURIComponent(id)}`, undefined, send);
}

const EventSchema = z.object({
	id: z.string(),
	type: z.string(),
	data: z.object({ object: z.record(z.string(), z.unknown()) }),
});

export type StripeEvent = z.infer<typeof EventSchema>;

const encoder = new TextEncoder();
const HEX_PAIR = /^(?:[0-9a-f]{2})+$/;

function hexBytes(hex: string): Uint8Array<ArrayBuffer> | undefined {
	if (!HEX_PAIR.test(hex)) return undefined;
	const bytes = new Uint8Array(hex.length / 2);
	for (let i = 0; i < bytes.length; i += 1)
		bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
	return bytes;
}

/**
 * The event a webhook request carries, where its `Stripe-Signature` header signs this very body
 * with the webhook's secret, recently: HMAC-SHA256 of the time and the body, any of its `v1`
 * signatures, compared in constant time by WebCrypto. Otherwise undefined.
 */
export async function verifiedEvent(
	payload: string,
	header: string | null,
	secret: string,
	nowMs: number,
): Promise<StripeEvent | undefined> {
	if (!header) return undefined;
	const fields = header.split(',').map((field) => {
		const at = field.indexOf('=');
		return [field.slice(0, at).trim(), field.slice(at + 1).trim()] as const;
	});
	const timestamp = Number(fields.find(([key]) => key === 't')?.[1]);
	if (
		!Number.isInteger(timestamp) ||
		Math.abs(nowMs / MS_PER_S - timestamp) > WEBHOOK_TOLERANCE_S
	) {
		return undefined;
	}
	const key = await crypto.subtle.importKey(
		'raw',
		encoder.encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['verify'],
	);
	const signed = encoder.encode(`${timestamp}.${payload}`);
	for (const [name, value] of fields) {
		const signature = name === 'v1' ? hexBytes(value) : undefined;
		if (signature && (await crypto.subtle.verify('HMAC', key, signature, signed))) {
			try {
				const parsed = EventSchema.safeParse(JSON.parse(payload));
				return parsed.success ? parsed.data : undefined;
			} catch {
				return undefined;
			}
		}
	}
	return undefined;
}
