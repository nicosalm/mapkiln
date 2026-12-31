// Writing to MapKiln from the site (PLAN D93): a question or feedback, which the server emails to
// support with the username of whoever is signed in.
import { SITE } from '@map/shared';
import { ShownError } from '../worlds/cloud';

export const SUPPORT_KINDS = ['contact', 'feedback'] as const;
export type SupportKind = (typeof SUPPORT_KINDS)[number];

export const SUPPORT_MESSAGE_MAX_LENGTH = 4_000;
export const SUPPORT_PATH = '/api/support';
/** What to do where a message could not be sent: the form is not the only way to support. */
export const TRY_AGAIN_OR_WRITE = `Try again, or write to ${SITE.support}.`;

export interface SupportMessage {
	kind: SupportKind;
	message: string;
	/** Where to reply. */
	email?: string;
	/** The route it was sent from, which holds no id or code as an address may. */
	route?: string;
	/** The check against bots, for someone signed out. */
	captchaToken?: string;
}

/** Sends a message to support; a refusal comes back as words for the person. */
export async function sendSupportMessage(
	message: SupportMessage,
	send: typeof fetch = fetch,
): Promise<void> {
	const response = await send(SUPPORT_PATH, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(message),
	});
	if (response.ok) return;
	const said = (await response.json().catch(() => undefined)) as { message?: string } | undefined;
	if (said?.message) throw new ShownError(said.message);
	throw new Error(`Support answered ${response.status}`);
}
