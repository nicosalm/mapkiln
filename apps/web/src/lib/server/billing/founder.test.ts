import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { applyStripeEvent } from './founder';
import type { StripeEvent } from './stripe';

/** The service role as the webhook calls it: each function's answer, and what it was asked. */
function service(answers: Record<string, unknown>) {
	const rpc = vi.fn(async (name: string) => ({ data: answers[name], error: null }));
	return { client: { rpc } as unknown as SupabaseClient, rpc };
}

const event = (type: string, object: Record<string, unknown>): StripeEvent => ({
	id: 'evt_1',
	type,
	data: { object },
});
const session = (overrides: Record<string, unknown> = {}) => ({
	id: 'cs_1',
	client_reference_id: 'acct-1',
	payment_intent: 'pi_1',
	payment_status: 'paid',
	metadata: { product: 'founder_lifetime' },
	...overrides,
});

describe('Stripe’s events, on the founder lifetime', () => {
	it('record a paid checkout once, by its account, checkout and payment', async () => {
		const { client, rpc } = service({ record_founder_purchase: 'recorded' });
		expect(await applyStripeEvent(client, event('checkout.session.completed', session()))).toBe(
			'recorded',
		);
		expect(rpc).toHaveBeenCalledWith('record_founder_purchase', {
			p_user: 'acct-1',
			p_session: 'cs_1',
			p_payment: 'pi_1',
		});
		expect(
			await applyStripeEvent(client, event('checkout.session.async_payment_succeeded', session())),
		).toBe('recorded');
	});

	it('record one a promotion code left nothing to pay for, with no payment to refund', async () => {
		const { client, rpc } = service({ record_founder_purchase: 'recorded' });
		const free = session({ payment_status: 'no_payment_required', payment_intent: null });
		expect(await applyStripeEvent(client, event('checkout.session.completed', free))).toBe(
			'recorded',
		);
		expect(rpc).toHaveBeenCalledWith('record_founder_purchase', {
			p_user: 'acct-1',
			p_session: 'cs_1',
			p_payment: null,
		});
	});

	it('leave a checkout not yet paid, or for anything else, alone', async () => {
		const { client, rpc } = service({});
		expect(
			await applyStripeEvent(
				client,
				event('checkout.session.completed', session({ payment_status: 'unpaid' })),
			),
		).toBe('ignored');
		expect(
			await applyStripeEvent(
				client,
				event('checkout.session.completed', session({ metadata: { product: 'other' } })),
			),
		).toBe('ignored');
		expect(await applyStripeEvent(client, event('invoice.paid', {}))).toBe('ignored');
		expect(rpc).not.toHaveBeenCalled();
	});

	it('end the purchase on a refund in full or a dispute, never on a partial refund', async () => {
		const { client, rpc } = service({ end_founder_purchase: true });
		expect(
			await applyStripeEvent(
				client,
				event('charge.refunded', { payment_intent: 'pi_1', refunded: true }),
			),
		).toBe('ended');
		expect(
			await applyStripeEvent(client, event('charge.dispute.created', { payment_intent: 'pi_1' })),
		).toBe('ended');
		expect(rpc).toHaveBeenCalledWith('end_founder_purchase', { p_payment: 'pi_1' });
		rpc.mockClear();
		expect(
			await applyStripeEvent(
				client,
				event('charge.refunded', { payment_intent: 'pi_1', refunded: false }),
			),
		).toBe('ignored');
		expect(rpc).not.toHaveBeenCalled();
	});
});
