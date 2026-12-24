// Starting a new world: the worlds page's New world and the site's Start drawing are one action.
import { goto } from '$app/navigation';
import { type Entitlements, myEntitlements } from '../account/entitlements';
import { notify } from '../notify';
import { limitReached, newWorldRefusal, signedIn } from './cloud';
import { requestPersistentStorage } from './storage';
import { createWorld, type WorldStart } from './worlds';

/** What a world is started from: nothing, a starter continent, or the landing page's world as it stands. */
export type Start = WorldStart | 'landing';

const STORAGE_NOTICE_KEY = 'mapkiln:storage-notice-shown';

/**
 * Asks the browser to keep the site's storage, and explains once to a guest that their worlds
 * live only in this browser. Someone signed in is told nothing: theirs are kept in the account.
 */
export async function protectStorage(): Promise<void> {
	const result = await requestPersistentStorage();
	if (await signedIn()) return;
	let shown = false;
	try {
		shown = localStorage.getItem(STORAGE_NOTICE_KEY) !== null;
		localStorage.setItem(STORAGE_NOTICE_KEY, 'yes');
	} catch {
		shown = false;
	}
	if (!shown && result !== 'persisted') {
		notify.info('Worlds are saved in this browser', {
			description: 'Sign up to keep them in the cloud, or export a backup from a world’s menu.',
		});
	}
}

/** What the signed-in account's plan includes, if it can be read. */
async function planHeld(): Promise<Entitlements | undefined> {
	const signedInTo = await signedIn();
	return signedInTo && myEntitlements(signedInTo.cloud.client).catch(() => undefined);
}

/** Makes a new world, blank, with a starter continent or from the landing page's, and opens it in the editor. */
export async function startWorld(start: Start = 'blank'): Promise<void> {
	let id: string;
	try {
		id =
			start === 'landing'
				? await (await import('./demo')).keepDemoWorld()
				: await createWorld(undefined, start);
	} catch (error) {
		const atLimit = limitReached(error) !== undefined;
		const refusal = newWorldRefusal(error, atLimit ? await planHeld() : undefined);
		if (!refusal) throw error;
		notify.error(refusal.title, { description: refusal.description });
		return;
	}
	// A blank world has nothing to lose yet, so the editor does this at the first stroke.
	if (start !== 'blank') void protectStorage();
	await goto(`/w/${id}`);
}
