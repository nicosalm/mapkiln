// This browser's copies of cloud worlds, cleared when the account signs out, so the next person
// at a shared computer is left none of them. A guest's worlds are theirs in this browser and
// stay, as does any copy that may hold edits its room has not kept (`unsent.ts`): those open
// and are sent the next time the account signs in here.
import { whileClosed } from './open-lock';
import { mayHoldUnsent } from './unsent';
import { listWorlds } from './world-list';
import { DOC_PREFIX, deleteWorld } from './worlds';

/** The worlds this browser keeps a document of; none where the browser cannot list its databases. */
async function keptWorldIds(): Promise<string[]> {
	if (!indexedDB.databases) return [];
	const databases = await indexedDB.databases();
	return databases.flatMap(({ name }) =>
		name?.startsWith(DOC_PREFIX) ? [name.slice(DOC_PREFIX.length)] : [],
	);
}

/** The copies signing out clears: every cloud world's whose room has all of it. */
export async function clearableCopies(): Promise<string[]> {
	const guests = new Set((await listWorlds()).map(({ id }) => id));
	return (await keptWorldIds()).filter((id) => !guests.has(id) && !mayHoldUnsent(id));
}

/** Clears them, but for any open in a tab, which goes on saving there. True once none is left to clear. */
export async function clearCloudCopies(): Promise<boolean> {
	const cleared = await Promise.all(
		(await clearableCopies()).map((id) => whileClosed(id, () => deleteWorld(id))),
	);
	return cleared.every(Boolean);
}
