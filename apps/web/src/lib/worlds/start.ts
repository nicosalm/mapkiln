// Starting a new world: the worlds page's New world and the site's Start drawing are one action.
import { goto } from '$app/navigation';
import { notify } from '../notify';
import { requestPersistentStorage } from './storage';
import { createWorld } from './worlds';

const STORAGE_NOTICE_KEY = 'mapkiln:storage-notice-shown';

/** Explains once that guest worlds live only in this browser. */
export async function protectStorage(): Promise<void> {
	const result = await requestPersistentStorage();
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

/** Makes a new world in this browser and opens it in the editor. */
export async function startWorld(): Promise<void> {
	const id = await createWorld();
	void protectStorage();
	await goto(`/w/${id}`);
}
