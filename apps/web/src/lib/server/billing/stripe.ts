// Stripe over its REST API (PLAN D87), as much as the founder lifetime needs: a Checkout Session
// made for one account, and the events its webhook sends, believed only once their signature
// checks out.
import { z } from 'zod';
import { FOUNDER_PRODUCT } from '../../account/marks';

/** Every request asks for this API version: Managed Payments needs it or a later one. */
export const STRIPE_VERSION = '2025-03-31.basil';
const STRIPE_API = 'https://api.stripe.com/v1';
/** How old an event's signature may be, against replays: Stripe's own default. */
export const WEBHOOK_TOLERANCE_S = 300;
/** A checkout left this long expires, Stripe's least: few can sell past the offer's last place. */
export const CHECKOUT_OPEN_S = 30 * 60;
const MS_PER_S = 1000;

export interface StripeSettings {
	secretKey: string;
	founderPrice: string;
	/** Stripe as the merchant of record, collecting tax itself; else Checkout with Stripe Tax. */
	managedPayments: boolean;
}

export interface FounderCheckout {
	accountId: string;
	email?: string;
	/** Where the buyer comes back to, having paid or not. */
	successUrl: string;
	cancelUrl: string;
	nowMs: number;
}

const CreatedSchema = z.object({ id: z.string(), url: z.string() });

/** A Checkout Session for the founder lifetime, for one account; its page's address. */
export async function createFounderCheckout(
	settings: StripeSettings,
	checkout: FounderCheckout,
	send: typeof fetch = fetch,
): Promise<{ id: string; url: string }> {
	const params = new URLSearchParams({
		mode: 'payment',
		'line_items[0][price]': settings.founderPrice,
		'line_items[0][quantity]': '1',
		client_reference_id: checkout.accountId,
		'metadata[product]': FOUNDER_PRODUCT,
		success_url: checkout.successUrl,
		cancel_url: checkout.cancelUrl,
		allow_promotion_codes: 'true',
		expires_at: String(Math.floor(checkout.nowMs / MS_PER_S) + CHECKOUT_OPEN_S),
	});
	if (checkout.email) params.set('customer_email', checkout.email);
	if (settings.managedPayments) params.set('managed_payments[enabled]', 'true');
	else params.set('automatic_tax[enabled]', 'true');
	const response = await send(`${STRIPE_API}/checkout/sessions`, {
		method: 'POST',
		headers: {
			authorization: `Bearer ${settings.secretKey}`,
			'stripe-version': STRIPE_VERSION,
			'content-type': 'application/x-www-form-urlencoded',
		},
		body: params,
	});
	const body: unknown = await response.json().catch(() => undefined);
	if (!response.ok) throw new Error(`Stripe made no checkout (${response.status})`);
	return CreatedSchema.parse(body);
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
