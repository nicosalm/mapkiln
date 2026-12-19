// Stripe's settings for this deployment (PLAN D87), read on the server alone: where any is
// missing, nothing is sold.
import {
	STRIPE_MANAGED_PAYMENTS,
	STRIPE_SECRET_KEY,
	STRIPE_SUPPORTER_MONTHLY_PRICE,
	STRIPE_SUPPORTER_YEARLY_PRICE,
	STRIPE_WEBHOOK_SECRET,
} from '$app/env/private';
import type { StripeSettings } from './stripe';

/** The settings checkout, the portal and the webhook need, or undefined where the deployment sells nothing. */
export function stripeSettings(): StripeSettings | undefined {
	if (!STRIPE_SECRET_KEY || !STRIPE_SUPPORTER_MONTHLY_PRICE || !STRIPE_SUPPORTER_YEARLY_PRICE) {
		return undefined;
	}
	return {
		secretKey: STRIPE_SECRET_KEY,
		prices: { month: STRIPE_SUPPORTER_MONTHLY_PRICE, year: STRIPE_SUPPORTER_YEARLY_PRICE },
		managedPayments: STRIPE_MANAGED_PAYMENTS !== 'false',
	};
}

export const WEBHOOK_SECRET = STRIPE_WEBHOOK_SECRET;
