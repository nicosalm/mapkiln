// Standard Webhooks (standardwebhooks.com), as Supabase signs its auth hooks: an HMAC-SHA256 of
// `<id>.<timestamp>.<body>` keyed by the shared secret, sent as `v1,<base64>` in
// `webhook-signature`, beside `webhook-id` and `webhook-timestamp` (seconds).

/** A signature older or newer than this is refused, so a captured call cannot be replayed later. */
export const SIGNATURE_TOLERANCE_S = 5 * 60;
const SECRET_PREFIX = /^(v1,)?whsec_/;
const SIGNATURE_VERSION = 'v1,';
const MS_PER_S = 1000;

function base64Bytes(base64: string): Uint8Array<ArrayBuffer> {
	const binary = atob(base64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
	return bytes;
}

function bytesBase64(bytes: ArrayBuffer): string {
	return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

/** Compares in time that does not depend on where two strings first differ. */
function sameText(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let difference = 0;
	for (let i = 0; i < a.length; i += 1) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return difference === 0;
}

/** The signature of a body as Standard Webhooks makes it, in base64. */
export async function signWebhook(
	secret: string,
	id: string,
	timestampS: number,
	body: string,
): Promise<string> {
	const key = await crypto.subtle.importKey(
		'raw',
		base64Bytes(secret.replace(SECRET_PREFIX, '')),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign'],
	);
	const mac = await crypto.subtle.sign(
		'HMAC',
		key,
		new TextEncoder().encode(`${id}.${timestampS}.${body}`),
	);
	return bytesBase64(mac);
}

/** Whether a call was signed with `secret` within the tolerance; any of several signatures may match. */
export async function verifyWebhook(
	secret: string,
	headers: Headers,
	body: string,
	nowMs: number = Date.now(),
): Promise<boolean> {
	const id = headers.get('webhook-id');
	const timestamp = headers.get('webhook-timestamp');
	const signatures = headers.get('webhook-signature');
	if (!id || !timestamp || !signatures) return false;
	const timestampS = Number(timestamp);
	if (
		!Number.isInteger(timestampS) ||
		Math.abs(nowMs / MS_PER_S - timestampS) > SIGNATURE_TOLERANCE_S
	)
		return false;
	const expected = await signWebhook(secret, id, timestampS, body);
	return signatures
		.split(' ')
		.filter((signature) => signature.startsWith(SIGNATURE_VERSION))
		.some((signature) => sameText(signature.slice(SIGNATURE_VERSION.length), expected));
}
