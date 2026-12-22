import { describe, expect, it, onTestFinished } from 'vitest';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import { clearableCopies, clearCloudCopies } from './cloud-copies';
import { holdOpen } from './open-lock';
import { forgetStored, noteStored } from './unsent';
import { createWorld, DOC_PREFIX, deleteWorld } from './worlds';

/** A cloud world's copy as the editor leaves it once its room has it: a document, marked stored, not in the guest's list. */
async function cloudCopy(): Promise<string> {
	const id = crypto.randomUUID();
	const doc = new Y.Doc();
	const persistence = new IndexeddbPersistence(`${DOC_PREFIX}${id}`, doc);
	await persistence.whenSynced;
	doc.getMap('test').set('coast', 'drawn');
	await persistence.destroy();
	doc.destroy();
	noteStored(id);
	onTestFinished(() => deleteWorld(id));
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
		forgetStored(copy);
		await clearCloudCopies();
		expect(await keptHere(copy)).toBe(true);
		noteStored(copy);
		await clearCloudCopies();
		expect(await keptHere(copy)).toBe(false);
	});

	// Regression: deleting a document closes the database of the tab that has it open, and that tab's
	// later edits were neither saved nor sent.
	it('are kept while a tab has them open, and cleared once it lets go', async () => {
		const copy = await cloudCopy();
		const letGo = await holdOpen(copy);
		expect(await clearCloudCopies()).toBe(false);
		expect(await keptHere(copy)).toBe(true);
		letGo();
		await expect.poll(() => clearCloudCopies()).toBe(true);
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
