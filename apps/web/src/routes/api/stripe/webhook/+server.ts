// Stripe's webhook (PLAN D87; DATA_MODEL §5): an event believed only once its signature checks out,
// its subscription then read afresh from Stripe, or ended there where its money went back, and
// written through the service role, one of the three places that use it (docs/architecture.md). Stripe
// sends an event again until it is answered, and applying one twice changes nothing.
import { json } from '@sveltejs/kit';
import { requireService } from '#lib/server/admin/service.js';
import { stripeSettings, WEBHOOK_SECRET } from '#lib/server/billing/config.js';
import {
	cancelSubscription,
	retrieveSubscription,
	subscriptionsPaidBy,
	verifiedEvent,
} from '#lib/server/billing/stripe.js';
import { applyStripeEvent } from '#lib/server/billing/subscriptions.js';
import { declaresAtMost, EVENT_MAX_BYTES, TOO_LARGE } from '#lib/server/body.js';
import type { RequestHandler } from './$types';

const HTTP = { badRequest: 400, notFound: 404 } as const;
const SIGNATURE_HEADER = 'stripe-signature';

export const POST: RequestHandler = async ({ request }) => {
	const settings = stripeSettings();
	if (!WEBHOOK_SECRET || !settings) return new Response(null, { status: HTTP.notFound });
	if (!declaresAtMost(request, EVENT_MAX_BYTES)) return new Response(null, { status: TOO_LARGE });
	const payload = await request.text();
	const nowMs = Date.now();
	const event = await verifiedEvent(
		payload,
		request.headers.get(SIGNATURE_HEADER),
		WEBHOOK_SECRET,
		nowMs,
	);
	if (!event) return new Response(null, { status: HTTP.badRequest });
	const outcome = await applyStripeEvent(
		requireService(),
		event,
		{
			read: (subscription) => retrieveSubscription(settings, subscription),
			paidBy: (payment) => subscriptionsPaidBy(settings, payment),
			end: (subscription) => cancelSubscription(settings, subscription),
		},
		nowMs,
	);
	if (outcome === 'no_account') {
		console.error('a subscription names an account deleted since: cancel it in Stripe', event.id);
	}
	return json({ outcome });
};
