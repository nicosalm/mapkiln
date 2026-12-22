// Signing out, from the account menu or the account page (PLAN D54): it leaves whatever page showed
// the account's own things for the site's home, and leaves it first, since a page that asks for
// an account would send the person to sign in again the moment the account went. This browser's
// copies of the account's worlds go with it, but for edits no room has kept (`cloud-copies.ts`).
import { goto } from '$app/navigation';
import { accountSession } from './session.svelte';

export const HOME = '/';

/** The page that holds signing out while it asks about unsaved changes, if one does. */
let holder: (() => boolean) | undefined;

/**
 * Lets a page hold signing out: `hold` answers true where the page stops to ask first, and
 * calls `signOut` again once let go. Returns the function that releases the hold.
 */
export function holdSignOut(hold: () => boolean): () => void {
	holder = hold;
	return () => {
		if (holder === hold) holder = undefined;
	};
}

export async function signOut(): Promise<void> {
	if (holder?.()) return;
	await goto(HOME);
	await accountSession.signOut();
	// Read only now: the worlds' code is no part of the bar every page loads.
	const { clearCloudCopies } = await import('../worlds/cloud-copies');
	void clearCloudCopies().catch((error: unknown) => {
		console.error('This browser’s copies of the account’s worlds could not be cleared', error);
	});
}
