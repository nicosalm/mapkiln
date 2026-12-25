// A checkout subscribing the account signed in to Supporter (PLAN D87), monthly or yearly, unless
// a subscription of its own runs already. Its page's address comes back for the browser to go to;
// Stripe's webhook writes the subscription once it is paid, and the buyer comes back to Your worlds,
// to be thanked there (D162).
import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { CHECKOUT_DONE, CHECKOUT_PARAM, IntervalSchema } from '#lib/billing/supporter.js';
import { PRICING_PATH, WORLDS_PATH } from '#lib/components/site/site.js';
import { buyerOf, refused } from '#lib/server/billing/billing.js';
import { stripeSettings } from '#lib/server/billing/config.js';
import { createSupporterCheckout } from '#lib/server/billing/stripe.js';
import { declaresAtMost, JSON_MAX_BYTES, TOO_LARGE } from '#lib/server/body.js';
import { requestSupabase } from '#lib/server/supabase.js';
import type { RequestHandler } from './$types';

const HTTP = { invalid: 422 } as const;
const Asked = z.object({ interval: IntervalSchema });

export const POST: RequestHandler = async ({ cookies, request, url }) => {
	const settings = stripeSettings();
	const supabase = requestSupabase(cookies);
	if (!settings || !supabase) return refused('unavailable');
	if (!declaresAtMost(request, JSON_MAX_BYTES)) return new Response(null, { status: TOO_LARGE });
	const asked = Asked.safeParse(await request.json().catch(() => undefined));
	if (!asked.success) return json({ reason: 'interval' }, { status: HTTP.invalid });
	try {
		const buyer = await buyerOf(supabase);
		if (!buyer) return refused('sign-in');
		if (buyer.subscribed) return refused('subscribed');
		const back = new URL(WORLDS_PATH, url.origin);
		back.searchParams.set(CHECKOUT_PARAM, CHECKOUT_DONE);
		const checkout = await createSupporterCheckout(settings, {
			accountId: buyer.accountId,
			interval: asked.data.interval,
			customer: buyer.customer,
			email: buyer.email,
			successUrl: back.href,
			cancelUrl: new URL(PRICING_PATH, url.origin).href,
			atMs: Date.now(),
		});
		return json({ url: checkout });
	} catch (error) {
		console.error('a Supporter checkout was not made', error);
		return refused('unavailable');
	}
};
