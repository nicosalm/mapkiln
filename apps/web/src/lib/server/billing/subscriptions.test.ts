import { describe, expect, it, vi } from 'vitest';
import type { Supabase } from '../../supabase/types';
import type { StripeEvent } from './stripe';
import { applyStripeEvent, subscriptionOf, subscriptionTerm } from './subscriptions';

const NOW_MS = Date.parse('2026-12-19T12:00:00Z');
const S = (iso: string) => Date.parse(iso) / 1000;
const STARTED = '2026-12-01T00:00:00.000Z';
const PERIOD_END = '2027-01-01T00:00:00.000Z';

const subscription = (overrides: Record<string, unknown> = {}) => ({
	id: 'sub_1',
	customer: 'cus_1',
	status: 'active',
	start_date: S(STARTED),
	cancel_at: null,
	cancel_at_period_end: false,
	ended_at: null,
	metadata: { account: 'acct-1' },
	items: { data: [{ current_period_end: S(PERIOD_END) }] },
	...overrides,
});

const event = (type: string, object: Record<string, unknown>): StripeEvent => ({
	id: 'evt_1',
	type,
	data: { object },
});

describe('a subscription', () => {
	const base = { accountId: 'acct-1', customer: 'cus_1', subscription: 'sub_1', startsAt: STARTED };

	it('runs with no end while it renews, through a failed renewal’s retries too', () => {
		expect(subscriptionTerm(subscription(), NOW_MS)).toEqual({ ...base, endsAt: null });
		expect(subscriptionTerm(subscription({ status: 'past_due' }), NOW_MS)).toEqual({
			...base,
			endsAt: null,
		});
	});

	it('ends at its period’s end once cancelled, or when it is set to end', () => {
		expect(subscriptionTerm(subscription({ cancel_at_period_end: true }), NOW_MS)?.endsAt).toBe(
			PERIOD_END,
		);
		const at = '2027-02-14T00:00:00.000Z';
		expect(subscriptionTerm(subscription({ cancel_at: S(at) }), NOW_MS)?.endsAt).toBe(at);
	});

	it('has ended when Stripe ended it, or now where Stripe gives no time', () => {
		const ended = '2026-12-18T00:00:00.000Z';
		expect(
			subscriptionTerm(subscription({ status: 'canceled', ended_at: S(ended) }), NOW_MS)?.endsAt,
		).toBe(ended);
		expect(subscriptionTerm(subscription({ status: 'unpaid' }), NOW_MS)?.endsAt).toBe(
			new Date(NOW_MS).toISOString(),
		);
	});

	it('gives nothing before it is paid for, or where it names no account', () => {
		expect(subscriptionTerm(subscription({ status: 'incomplete' }), NOW_MS)).toBeUndefined();
		expect(subscriptionTerm(subscription({ metadata: {} }), NOW_MS)).toBeUndefined();
		expect(subscriptionTerm({ id: 'sub_1' }, NOW_MS)).toBeUndefined();
	});
});

describe('Stripe’s events', () => {
	it('name the subscription a completed checkout or a change is about, and nothing else', () => {
		expect(
			subscriptionOf(
				event('checkout.session.completed', { mode: 'subscription', subscription: 'sub_1' }),
			),
		).toBe('sub_1');
		expect(
			subscriptionOf(event('checkout.session.completed', { mode: 'payment', subscription: null })),
		).toBeUndefined();
		for (const type of ['created', 'updated', 'deleted']) {
			expect(subscriptionOf(event(`customer.subscription.${type}`, { id: 'sub_2' }))).toBe('sub_2');
		}
		expect(subscriptionOf(event('invoice.paid', { id: 'in_1' }))).toBeUndefined();
	});

	it('write the subscription as Stripe holds it now, not as the event carried it', async () => {
		const rpc = vi.fn(async () => ({ data: 'recorded', error: null }));
		const service = { rpc } as unknown as Supabase;
		const read = vi.fn(async () => subscription({ cancel_at_period_end: true }));
		const stale = event('customer.subscription.updated', subscription());
		expect(await applyStripeEvent(service, stale, read, NOW_MS)).toBe('recorded');
		expect(read).toHaveBeenCalledWith('sub_1');
		expect(rpc).toHaveBeenCalledWith('record_subscription', {
			p_user: 'acct-1',
			p_customer: 'cus_1',
			p_subscription: 'sub_1',
			p_starts: STARTED,
			p_ends: PERIOD_END,
		});
	});

	it('leave Postgres alone for an event Supporter does not hear', async () => {
		const rpc = vi.fn();
		const read = vi.fn();
		const outcome = await applyStripeEvent(
			{ rpc } as unknown as Supabase,
			event('charge.succeeded', { id: 'ch_1' }),
			read,
			NOW_MS,
		);
		expect(outcome).toBe('ignored');
		expect(read).not.toHaveBeenCalled();
		expect(rpc).not.toHaveBeenCalled();
	});
});
