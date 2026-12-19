// Stripe's customer portal for the account signed in (PLAN D87, D90): where Supporter is cancelled
// in one click, switched between monthly and yearly, and its card and invoices are kept. Only an
// account that has been Stripe's customer has one.
import { json } from '@sveltejs/kit';
import { buyerOf, refused } from '#lib/server/billing/billing.js';
import { stripeSettings } from '#lib/server/billing/config.js';
import { createPortalSession } from '#lib/server/billing/stripe.js';
import { requestSupabase } from '#lib/server/supabase.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ cookies, url }) => {
	const settings = stripeSettings();
	const supabase = requestSupabase(cookies);
	if (!settings || !supabase) return refused('unavailable');
	try {
		const buyer = await buyerOf(supabase);
		if (!buyer) return refused('sign-in');
		if (!buyer.customer) return refused('no-customer');
		const portal = await createPortalSession(
			settings,
			buyer.customer,
			new URL('/account', url.origin).href,
		);
		return json({ url: portal });
	} catch (error) {
		console.error('a portal session was not made', error);
		return refused('unavailable');
	}
};
