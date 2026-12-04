// Stripe's settings for this deployment (PLAN D87), read on the server alone: where any is
// missing, nothing is sold.
import {
	STRIPE_FOUNDER_PRICE,
	STRIPE_MANAGED_PAYMENTS,
	STRIPE_SECRET_KEY,
	STRIPE_WEBHOOK_SECRET,
} from '$app/env/private';
import type { StripeSettings } from './stripe';

/** The settings the checkout needs, or undefined where the deployment sells nothing. */
export function stripeSettings(): StripeSettings | undefined {
	if (!STRIPE_SECRET_KEY || !STRIPE_FOUNDER_PRICE) return undefined;
	return {
		secretKey: STRIPE_SECRET_KEY,
		founderPrice: STRIPE_FOUNDER_PRICE,
		managedPayments: STRIPE_MANAGED_PAYMENTS !== 'false',
	};
}

export const WEBHOOK_SECRET = STRIPE_WEBHOOK_SECRET;
