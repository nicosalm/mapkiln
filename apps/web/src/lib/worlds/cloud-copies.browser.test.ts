import { describe, expect, it, onTestFinished } from 'vitest';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import { clearableCopies, clearCloudCopies } from './cloud-copies';
import { forgetUnsent, noteUnsent } from './unsent';
import { createWorld, DOC_PREFIX, deleteWorld } from './worlds';

/** A cloud world's copy as the editor leaves it in this browser: a document, and no place in the guest's list. */
async function cloudCopy(): Promise<string> {
	const id = crypto.randomUUID();
	const doc = new Y.Doc();
	const persistence = new IndexeddbPersistence(`${DOC_PREFIX}${id}`, doc);
	await persistence.whenSynced;
	doc.getMap('test').set('coast', 'drawn');
	await persistence.destroy();
	doc.destroy();
	onTestFinished(async () => {
		forgetUnsent(id);
		await deleteWorld(id);
	});
	return id;
}

async function keptHere(id: string): Promise<boolean> {
	const databases = await indexedDB.databases();
	return databases.some(({ name }) => name === `${DOC_PREFIX}${id}`);
}

describe('this browser’s copies of cloud worlds, at sign-out', () => {
	it('are cleared where their rooms have all of them', async () => {
		const copy = await cloudCopy();
		expect(await clearableCopies()).toContain(copy);
		await clearCloudCopies();
		expect(await keptHere(copy)).toBe(false);
	});

	it('are kept where they may hold edits no room has, and cleared once those are stored', async () => {
		const copy = await cloudCopy();
		noteUnsent(copy);
		await clearCloudCopies();
		expect(await keptHere(copy)).toBe(true);
		forgetUnsent(copy);
		await clearCloudCopies();
		expect(await keptHere(copy)).toBe(false);
	});

	it('leave a guest’s worlds as they are', async () => {
		const guest = await createWorld('A guest’s');
		onTestFinished(() => deleteWorld(guest));
		expect(await clearableCopies()).not.toContain(guest);
		await clearCloudCopies();
		expect(await keptHere(guest)).toBe(true);
	});
});
