// What the checkout and the portal ask before they open a page of Stripe's: the account signed in,
// as its own session says, and its billing as Postgres gives it (`my_billing`), so every rule there
// decides for the person and the service role is not used.
import { json } from '@sveltejs/kit';
import { z } from 'zod';
import type { BillingRefusal } from '../../billing/supporter';
import type { Supabase } from '../../supabase/types';

const HTTP = { unauthorized: 401, conflict: 409, unavailable: 503 } as const;

const STATUS_OF: Record<BillingRefusal, number> = {
	'sign-in': HTTP.unauthorized,
	subscribed: HTTP.conflict,
	'no-customer': HTTP.conflict,
	unavailable: HTTP.unavailable,
};

/** The answer that says why no page of Stripe's opens. */
export const refused = (reason: BillingRefusal) => json({ reason }, { status: STATUS_OF[reason] });

const BillingSchema = z.object({ customer: z.string().nullable(), subscribed: z.boolean() });

export interface Buyer {
	accountId: string;
	email?: string;
	customer?: string;
	subscribed: boolean;
}

/** The account signed in and its billing, or undefined where no one is signed in. */
export async function buyerOf(supabase: Supabase): Promise<Buyer | undefined> {
	const { data } = await supabase.auth.getClaims();
	const accountId = data?.claims.sub;
	if (!accountId) return undefined;
	const billing = await supabase.rpc('my_billing');
	if (billing.error) {
		if (billing.error.code === '42501') return undefined;
		throw new Error(billing.error.message);
	}
	const read = BillingSchema.parse(billing.data);
	return {
		accountId,
		email: typeof data.claims.email === 'string' ? data.claims.email : undefined,
		customer: read.customer ?? undefined,
		subscribed: read.subscribed,
	};
}
