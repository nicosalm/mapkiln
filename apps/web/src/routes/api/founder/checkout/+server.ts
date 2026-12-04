// A checkout for the founder lifetime (PLAN D87), opened for the account signed in while the offer
// is open and the account does not hold it already. Its page's address comes back for the browser
// to go to; Stripe's webhook writes the purchase once it is paid.

import { json } from '@sveltejs/kit';
import { FOUNDER_PURCHASE, PURCHASE_PARAM } from '#lib/billing/founder.js';
import { stripeSettings } from '#lib/server/billing/config.js';
import { founderOffer } from '#lib/server/billing/founder.js';
import { createFounderCheckout } from '#lib/server/billing/stripe.js';
import { ownMarks } from '#lib/server/marks.js';
import { requestSupabase } from '#lib/server/supabase.js';
import type { RequestHandler } from './$types';

const HTTP = { unauthorized: 401, conflict: 409, unavailable: 503 } as const;

export const POST: RequestHandler = async ({ cookies, url }) => {
	const settings = stripeSettings();
	const supabase = requestSupabase(cookies);
	if (!settings || !supabase) return json({ reason: 'unavailable' }, { status: HTTP.unavailable });
	const { data } = await supabase.auth.getClaims();
	const accountId = data?.claims.sub;
	if (!accountId) return json({ reason: 'sign-in' }, { status: HTTP.unauthorized });
	const nowMs = Date.now();
	const [offer, marks] = await Promise.all([founderOffer(supabase), ownMarks(supabase, false)]);
	if (marks.includes('founder')) return json({ reason: 'founder' }, { status: HTTP.conflict });
	if (!offer.open) return json({ reason: 'closed' }, { status: HTTP.conflict });
	try {
		const back = new URL('/account', url.origin);
		back.searchParams.set(PURCHASE_PARAM, FOUNDER_PURCHASE);
		const checkout = await createFounderCheckout(settings, {
			accountId,
			email: typeof data?.claims.email === 'string' ? data.claims.email : undefined,
			successUrl: back.href,
			cancelUrl: new URL('/pricing', url.origin).href,
			nowMs,
		});
		return json({ url: checkout.url });
	} catch (error) {
		console.error('a founder checkout was not made', error);
		return json({ reason: 'unavailable' }, { status: HTTP.unavailable });
	}
};
