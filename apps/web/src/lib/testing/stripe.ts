// What Stripe sends, made for tests: a webhook request's `Stripe-Signature` header for a body,
// signed with the webhook's secret as Stripe signs it.

const encoder = new TextEncoder();
const MS_PER_S = 1000;

/** The header Stripe would send with this body at `nowMs`. */
export async function signedHeader(
	payload: string,
	secret: string,
	nowMs: number,
): Promise<string> {
	const timestamp = Math.floor(nowMs / MS_PER_S);
	const key = await crypto.subtle.importKey(
		'raw',
		encoder.encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign'],
	);
	const signature = new Uint8Array(
		await crypto.subtle.sign('HMAC', key, encoder.encode(`${timestamp}.${payload}`)),
	);
	const hex = [...signature].map((byte) => byte.toString(16).padStart(2, '0')).join('');
	return `t=${timestamp},v1=${hex}`;
}
