// Saves the display name that `name-form.svelte` asks for.
import { couldNot } from '../failures';
import { signedIn } from '../worlds/cloud';
import { accountSession } from './session.svelte';
import { NAME_REFUSED, writeDisplayName } from './settings.svelte';

/** Saves the person's display name. Returns why it was refused, or nothing once it is saved. */
export async function saveOwnName(typed: string): Promise<string | undefined> {
	const failed = couldNot('save your display name');
	const signedInTo = await signedIn();
	if (!signedInTo) return failed;
	const written = await writeDisplayName(signedInTo.cloud.client, signedInTo.account.id, typed);
	if (written === 'failed') return failed;
	if (written !== 'saved') return NAME_REFUSED[written];
	await accountSession.refresh();
	return undefined;
}
