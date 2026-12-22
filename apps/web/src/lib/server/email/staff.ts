// Telling staff at MODERATION_EMAIL of something that waits for them in the admin queue. It is
// recorded whatever becomes of its email: staff see it in the queue regardless.
import { env } from 'cloudflare:workers';
import { MODERATION_EMAIL } from '$app/env/private';
import type { OutgoingEmail } from './messages';
import { sendAll } from './send';

/** Sends staff what `write` makes for their address, where email is set up; `failed` heads the log of a failure. */
export async function tellStaff(
	write: (to: string) => OutgoingEmail | Promise<OutgoingEmail>,
	failed: string,
): Promise<void> {
	if (!MODERATION_EMAIL || !env.EMAIL) return;
	try {
		await sendAll(env.EMAIL, [await write(MODERATION_EMAIL)]);
	} catch (error) {
		console.error(failed, error);
	}
}
