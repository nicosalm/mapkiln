// The founder lifetime's offer and checkout, as the pricing and account pages ask the app's server
// for them (PLAN D87): how many places are left, and a checkout opened for the account signed in.
// The offer last read is kept in the browser, so a page draws it whole until the server answers
// anew (PLAN D124).
import { z } from 'zod';
import { kept } from '../kept';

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

/** The offer as Postgres gives it (`founder_offer`), read by the server and the page alike. */
export const FounderOfferSchema = z.object({
	places: z.number(),
	sold: z.number(),
	/** When the offer closes, where config names a day. */
	closesAt: z.string().nullable(),
	open: z.boolean(),
});

/** The offer as a page is given it: Postgres's, and whether this deployment sells it (Stripe's settings are in place). */
const Offer = FounderOfferSchema.extend({ checkout: z.boolean() });
export type OfferState = z.infer<typeof Offer>;

/** The offer this browser last read. */
const lastOffer = kept('mapkiln:founder-offer', Offer);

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

/** The offer this browser last read; none where it read none or keeps nothing. */
export const keptOffer = (): OfferState | undefined => lastOffer.read();

/** The offer as the server gives it now, kept for the next page that shows it. */
export async function readOffer(send: typeof fetch = fetch): Promise<OfferState | undefined> {
	const response = await send(FOUNDER_OFFER_API).catch(() => undefined);
	if (!response?.ok) return undefined;
	const read = Offer.safeParse(await response.json().catch(() => undefined));
	if (!read.success) return undefined;
	lastOffer.keep(read.data);
	return read.data;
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
