// Stripe's webhook (PLAN D87; DATA_MODEL §5): an event believed only once its signature checks out,
// then applied to the founder lifetime through the service role, one of the three places that use
// it (CLAUDE.md, Admin). Stripe sends an event again until it is answered, and applying one twice
// changes nothing.

import { json } from '@sveltejs/kit';
import { requireService } from '#lib/server/admin/service.js';
import { WEBHOOK_SECRET } from '#lib/server/billing/config.js';
import { applyStripeEvent } from '#lib/server/billing/founder.js';
import { verifiedEvent } from '#lib/server/billing/stripe.js';
import { declaresAtMost, EVENT_MAX_BYTES, TOO_LARGE } from '#lib/server/body.js';
import type { RequestHandler } from './$types';

const HTTP = { badRequest: 400, notFound: 404 } as const;
const SIGNATURE_HEADER = 'stripe-signature';

export const POST: RequestHandler = async ({ request }) => {
	if (!WEBHOOK_SECRET) return new Response(null, { status: HTTP.notFound });
	if (!declaresAtMost(request, EVENT_MAX_BYTES)) return new Response(null, { status: TOO_LARGE });
	const payload = await request.text();
	const event = await verifiedEvent(
		payload,
		request.headers.get(SIGNATURE_HEADER),
		WEBHOOK_SECRET,
		Date.now(),
	);
	if (!event) return new Response(null, { status: HTTP.badRequest });
	const outcome = await applyStripeEvent(requireService(), event);
	if (outcome === 'no_account') {
		console.error(
			'a founder lifetime was paid for by an account deleted since: refund it',
			event.id,
		);
	}
	return json({ outcome });
};
