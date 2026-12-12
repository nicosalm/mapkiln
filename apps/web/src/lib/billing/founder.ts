// The founder lifetime's offer and checkout, as the pricing and account pages ask the app's server
// for them (PLAN D87): how many places are left, and a checkout opened for the account signed in.

export const FOUNDER_OFFER_API = '/api/founder/offer';
export const FOUNDER_CHECKOUT_API = '/api/founder/checkout';
/** Where Stripe sends a buyer back: the account page, told a purchase is on its way. */
export const PURCHASE_PARAM = 'purchase';
export const FOUNDER_PURCHASE = 'founder';

/**
 * The places the founder lifetime is sold in (PLAN D87): what the offer's copy says, and what is
 * drawn until the offer itself is read, which says how many there are.
 */
export const FOUNDER_PLACES = 200;

export interface OfferState {
	places: number;
	sold: number;
	/** When the offer closes, where config names a day. */
	closesAt: string | null;
	open: boolean;
	/** Whether this deployment sells it: Stripe's settings are in place. */
	checkout: boolean;
}

export const CHECKOUT_REFUSALS = ['sign-in', 'founder', 'closed', 'unavailable'] as const;
export type CheckoutRefusal = (typeof CHECKOUT_REFUSALS)[number];

export const REFUSAL_MESSAGES: Record<CheckoutRefusal, string> = {
	'sign-in': 'Sign in to buy the founder lifetime.',
	founder: 'You hold the founder lifetime already.',
	closed: 'The founder offer has ended.',
	unavailable: 'Checkout is not available right now. Try again later.',
};

const isRefusal = (value: unknown): value is CheckoutRefusal =>
	CHECKOUT_REFUSALS.some((refusal) => refusal === value);

export async function readOffer(send: typeof fetch = fetch): Promise<OfferState | undefined> {
	const response = await send(FOUNDER_OFFER_API).catch(() => undefined);
	if (!response?.ok) return undefined;
	return (await response.json().catch(() => undefined)) as OfferState | undefined;
}

/** Opens a checkout for the account signed in: its page's address, or why there is none. */
export async function startCheckout(
	send: typeof fetch = fetch,
): Promise<{ url: string } | { refused: CheckoutRefusal }> {
	const response = await send(FOUNDER_CHECKOUT_API, { method: 'POST' }).catch(() => undefined);
	const body = (await response?.json().catch(() => undefined)) as
		| { url?: unknown; reason?: unknown }
		| undefined;
	if (response?.ok && typeof body?.url === 'string') return { url: body.url };
	return { refused: isRefusal(body?.reason) ? body.reason : 'unavailable' };
}
