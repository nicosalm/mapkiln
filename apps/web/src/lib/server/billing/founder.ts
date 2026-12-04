// The founder lifetime as Stripe's events change it (PLAN D87, D90; DATA_MODEL §5): a paid
// checkout recorded once, through the service role, and the purchase ended when its payment is
// refunded in full or disputed, so the mark goes and the place returns.
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { FOUNDER_PRODUCT } from '../../account/marks';
import type { StripeEvent } from './stripe';

export type FounderOutcome =
	| 'recorded'
	| 'already'
	| 'no_account'
	| 'ended'
	| 'unchanged'
	| 'ignored';

const SessionSchema = z.object({
	id: z.string(),
	client_reference_id: z.string().nullable(),
	payment_intent: z.string().nullable(),
	payment_status: z.enum(['paid', 'unpaid', 'no_payment_required']),
	metadata: z.record(z.string(), z.string()).nullable(),
});
const ChargeSchema = z.object({ payment_intent: z.string().nullable(), refunded: z.boolean() });
const DisputeSchema = z.object({ payment_intent: z.string().nullable() });

/** A checkout's payment taken in full: a promotion code may leave nothing to pay. */
const SETTLED = new Set(['paid', 'no_payment_required']);

/** What an event does to the founder lifetime; any event the founder lifetime does not hear is ignored. */
export async function applyStripeEvent(
	service: SupabaseClient,
	event: StripeEvent,
): Promise<FounderOutcome> {
	switch (event.type) {
		case 'checkout.session.completed':
		case 'checkout.session.async_payment_succeeded': {
			const session = SessionSchema.safeParse(event.data.object);
			if (!session.success || session.data.metadata?.product !== FOUNDER_PRODUCT) return 'ignored';
			const { id, client_reference_id: accountId, payment_intent, payment_status } = session.data;
			if (!accountId || !SETTLED.has(payment_status)) return 'ignored';
			const { data, error } = await service.rpc('record_founder_purchase', {
				p_user: accountId,
				p_session: id,
				p_payment: payment_intent,
			});
			if (error) throw new Error(error.message);
			return z.enum(['recorded', 'already', 'no_account']).parse(data);
		}
		case 'charge.refunded': {
			const charge = ChargeSchema.safeParse(event.data.object);
			// A partial refund leaves the purchase standing; only a payment refunded in full ends it.
			if (!charge.success || !charge.data.refunded || !charge.data.payment_intent) return 'ignored';
			return endPurchase(service, charge.data.payment_intent);
		}
		case 'charge.dispute.created': {
			const dispute = DisputeSchema.safeParse(event.data.object);
			if (!dispute.success || !dispute.data.payment_intent) return 'ignored';
			return endPurchase(service, dispute.data.payment_intent);
		}
		default:
			return 'ignored';
	}
}

async function endPurchase(service: SupabaseClient, payment: string): Promise<FounderOutcome> {
	const { data, error } = await service.rpc('end_founder_purchase', { p_payment: payment });
	if (error) throw new Error(error.message);
	return data === true ? 'ended' : 'unchanged';
}

const OfferSchema = z.object({
	places: z.number(),
	sold: z.number(),
	closesAt: z.string().nullable(),
	open: z.boolean(),
});

export type FounderOffer = z.infer<typeof OfferSchema>;

/** The offer as anyone may see it: its places, how many are sold, when it closes and whether it is open. */
export async function founderOffer(supabase: SupabaseClient): Promise<FounderOffer> {
	const { data, error } = await supabase.rpc('founder_offer');
	if (error) throw new Error(error.message);
	return OfferSchema.parse(data);
}
