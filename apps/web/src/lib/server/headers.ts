// What every answer of the app carries, whichever page or route gave it. The app sets no other
// content security policy: one set later has to carry `frame-ancestors` itself.

/** A browser reads an answer as the type it says, and tells another site the app's address without its path. */
const ALWAYS = {
	'x-content-type-options': 'nosniff',
	'referrer-policy': 'strict-origin-when-cross-origin',
} as const;

/**
 * No other site shows a page of the app inside one of its own, where a click meant for that site
 * could be led onto a button here.
 */
const OWN_FRAMES_ONLY = { 'content-security-policy': "frame-ancestors 'self'" } as const;

/** The answer with the app's security headers; `framed` leaves it free to be shown in any frame. */
export function withSecurityHeaders(response: Response, { framed = false } = {}): Response {
	return withHeaders(response, { ...ALWAYS, ...(framed ? {} : OWN_FRAMES_ONLY) });
}

/** The answer carrying these headers as well as its own. */
export function withHeaders(
	response: Response,
	headers: Readonly<Record<string, string>>,
): Response {
	let answer = response;
	for (const [name, value] of Object.entries(headers)) {
		try {
			answer.headers.set(name, value);
		} catch {
			// An answer passed on from elsewhere keeps its headers shut: a copy takes them.
			answer = new Response(answer.body, answer);
			answer.headers.set(name, value);
		}
	}
	return answer;
}
