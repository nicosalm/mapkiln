// Supporter as Stripe's events change it (PLAN D87, D99; DATA_MODEL §5). An event says only that a
// subscription changed: the subscription is read afresh from Stripe and written as it stands, so
// events that arrive twice or out of order leave the newest state. It runs while Stripe keeps it,
// through the retries of a failed renewal, and ends when it is set to end or has ended.
import { z } from 'zod';
import type { Supabase } from '../../supabase/types';
import type { StripeEvent } from './stripe';

export type SubscriptionOutcome = 'recorded' | 'no_account' | 'ignored';

const MS_PER_S = 1000;

/** Stripe's statuses in which Supporter runs: a failed renewal keeps it through the retries (D99). */
const RUNNING = new Set(['active', 'trialing', 'past_due']);
/** Statuses that end it: cancelled, unpaid once the retries are spent, or never paid for. */
const ENDED = new Set(['canceled', 'unpaid', 'incomplete_expired', 'paused']);

const SubscriptionSchema = z.object({
	id: z.string(),
	customer: z.string(),
	status: z.string(),
	start_date: z.number(),
	cancel_at: z.number().nullable(),
	cancel_at_period_end: z.boolean(),
	ended_at: z.number().nullable(),
	metadata: z.record(z.string(), z.string()).nullable(),
	items: z.object({ data: z.array(z.object({ current_period_end: z.number() })) }),
});

/** A subscription as its account's row holds it. */
export interface SubscriptionTerm {
	accountId: string;
	customer: string;
	subscription: string;
	startsAt: string;
	/** None while it renews. */
	endsAt: string | null;
}

const iso = (seconds: number) => new Date(seconds * MS_PER_S).toISOString();

/**
 * What a subscription gives its account: undefined where it names no account (one made outside
 * the app's checkout) or is not yet paid for, which a later event settles.
 */
export function subscriptionTerm(
	subscription: unknown,
	nowMs: number,
): SubscriptionTerm | undefined {
	const parsed = SubscriptionSchema.safeParse(subscription);
	if (!parsed.success) return undefined;
	const sub = parsed.data;
	const accountId = sub.metadata?.account;
	if (!accountId) return undefined;
	const base = {
		accountId,
		customer: sub.customer,
		subscription: sub.id,
		startsAt: iso(sub.start_date),
	};
	if (ENDED.has(sub.status)) {
		return {
			...base,
			endsAt: sub.ended_at === null ? new Date(nowMs).toISOString() : iso(sub.ended_at),
		};
	}
	if (!RUNNING.has(sub.status)) return undefined;
	if (sub.cancel_at !== null) return { ...base, endsAt: iso(sub.cancel_at) };
	if (!sub.cancel_at_period_end) return { ...base, endsAt: null };
	const periodEnd = Math.max(...sub.items.data.map((item) => item.current_period_end));
	return { ...base, endsAt: Number.isFinite(periodEnd) ? iso(periodEnd) : null };
}

const CheckoutSchema = z.object({ mode: z.string(), subscription: z.string().nullable() });
const ObjectIdSchema = z.object({ id: z.string() });

/** The subscription an event is about, or undefined for any event Supporter does not hear. */
export function subscriptionOf(event: StripeEvent): string | undefined {
	switch (event.type) {
		case 'checkout.session.completed':
		case 'checkout.session.async_payment_succeeded': {
			const session = CheckoutSchema.safeParse(event.data.object);
			return session.success && session.data.mode === 'subscription'
				? (session.data.subscription ?? undefined)
				: undefined;
		}
		case 'customer.subscription.created':
		case 'customer.subscription.updated':
		case 'customer.subscription.deleted': {
			const subscription = ObjectIdSchema.safeParse(event.data.object);
			return subscription.success ? subscription.data.id : undefined;
		}
		default:
			return undefined;
	}
}

/** Writes the subscription an event is about as Stripe holds it now. */
export async function applyStripeEvent(
	service: Supabase,
	event: StripeEvent,
	read: (subscription: string) => Promise<unknown>,
	nowMs: number,
): Promise<SubscriptionOutcome> {
	const id = subscriptionOf(event);
	if (!id) return 'ignored';
	const term = subscriptionTerm(await read(id), nowMs);
	if (!term) return 'ignored';
	const { data, error } = await service.rpc('record_subscription', {
		p_user: term.accountId,
		p_customer: term.customer,
		p_subscription: term.subscription,
		p_starts: term.startsAt,
		p_ends: term.endsAt,
	});
	if (error) throw new Error(error.message);
	return z.enum(['recorded', 'no_account']).parse(data);
}
