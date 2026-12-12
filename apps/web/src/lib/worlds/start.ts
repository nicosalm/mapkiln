// Starting a new world: the worlds page's New world and the site's Start drawing are one action.
import { goto } from '$app/navigation';
import { notify } from '../notify';
import { AT_WORLD_LIMIT, limitReached, signedIn } from './cloud';
import { requestPersistentStorage } from './storage';
import { createWorld, type WorldStart } from './worlds';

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

/** Makes a new world, blank or with a starter continent, and opens it in the editor. */
export async function startWorld(start: WorldStart = 'blank'): Promise<void> {
	let id: string;
	try {
		id = await createWorld(undefined, start);
	} catch (error) {
		if (limitReached(error) !== 'maxWorlds') throw error;
		notify.error(AT_WORLD_LIMIT.title, { description: AT_WORLD_LIMIT.description });
		return;
	}
	void protectStorage();
	await goto(`/w/${id}`);
}
