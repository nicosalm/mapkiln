// Subscribing to Supporter and managing it, as the pricing and account pages ask the app's server
// for them (PLAN D87, D99): a Stripe Checkout opened for the account signed in, and Stripe's
// customer portal for one that has subscribed. Whether the account subscribes is read from
// Postgres and kept in the browser, so the pages draw the right button from their first frame.
import { z } from 'zod';
import { kept } from '../kept';
import type { Supabase } from '../supabase/types';

export const CHECKOUT_API = '/api/billing/checkout';
export const PORTAL_API = '/api/billing/portal';
/** What marks the address Stripe sends a buyer back to, Your worlds, for the thanks shown there. */
export const CHECKOUT_PARAM = 'checkout';
export const CHECKOUT_DONE = 'done';

/** How often Supporter is paid for; yearly is the default (PLAN D87). */
export const INTERVALS = ['year', 'month'] as const;
export type Interval = (typeof INTERVALS)[number];
export const DEFAULT_INTERVAL: Interval = 'year';
export const IntervalSchema = z.enum(INTERVALS);

/** Postgres's hint where an account is not deleted while its subscription renews. */
export const SUBSCRIBED_HINT = 'subscribed';

export const BILLING_REFUSALS = ['sign-in', 'subscribed', 'no-customer', 'unavailable'] as const;
export type BillingRefusal = (typeof BILLING_REFUSALS)[number];

export const REFUSAL_MESSAGES: Record<BillingRefusal, string> = {
	'sign-in': 'Sign in to subscribe.',
	subscribed: 'You already subscribe to Supporter. Manage it from your account page.',
	'no-customer': 'This account has no subscription to manage.',
	unavailable: 'Stripe could not be reached. Try again later.',
};

const isRefusal = (value: unknown): value is BillingRefusal =>
	BILLING_REFUSALS.some((refusal) => refusal === value);

/** Billing as the account signed in reads it (`my_billing`): whether it has been a customer, and subscribes now. */
const BillingSchema = z.object({ customer: z.boolean(), subscribed: z.boolean() });
export type Billing = z.infer<typeof BillingSchema>;

const lastBilling = kept('mapkiln:billing', BillingSchema.extend({ account: z.string() }));

/** The billing this browser last read for the account; none where it read none. */
export function keptBilling(accountId: string): Billing | undefined {
	const read = lastBilling.read();
	return read?.account === accountId
		? { customer: read.customer, subscribed: read.subscribed }
		: undefined;
}

/** The account's billing as Postgres gives it now, kept for the next page that shows it. */
export async function readBilling(client: Supabase, accountId: string): Promise<Billing> {
	const { data, error } = await client.rpc('my_billing');
	if (error) throw new Error(error.message);
	const row = z.object({ customer: z.string().nullable(), subscribed: z.boolean() }).parse(data);
	const billing = { customer: row.customer !== null, subscribed: row.subscribed };
	lastBilling.keep({ account: accountId, ...billing });
	return billing;
}

/** Asks the app's server for a page of Stripe's: its address, or why there is none. */
async function stripePage(
	api: string,
	body: unknown,
	send: typeof fetch,
): Promise<{ url: string } | { refused: BillingRefusal }> {
	const response = await send(api, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body),
	}).catch(() => undefined);
	const answer = (await response?.json().catch(() => undefined)) as
		| { url?: unknown; reason?: unknown }
		| undefined;
	if (response?.ok && typeof answer?.url === 'string') return { url: answer.url };
	return { refused: isRefusal(answer?.reason) ? answer.reason : 'unavailable' };
}

export const startCheckout = (interval: Interval, send: typeof fetch = fetch) =>
	stripePage(CHECKOUT_API, { interval }, send);

export const openPortal = (send: typeof fetch = fetch) => stripePage(PORTAL_API, {}, send);
