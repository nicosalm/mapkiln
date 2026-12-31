// Asking Cloudflare whether a Turnstile token is good (PLAN D95). Each is good for one request.
import { z } from 'zod';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const AnswerSchema = z.object({ success: z.boolean() });

/** Whether the token passes. One that cannot be checked does not. */
export async function passesTurnstile(
	secret: string,
	token: string | undefined,
	address: string,
	ask: typeof fetch = fetch,
): Promise<boolean> {
	if (!token) return false;
	try {
		const response = await ask(VERIFY_URL, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ secret, response: token, remoteip: address }),
		});
		return AnswerSchema.parse(await response.json()).success;
	} catch (error) {
		console.error('turnstile check failed', error);
		return false;
	}
}
