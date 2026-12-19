import { describe, expect, it, onTestFinished } from 'vitest';
import { createWorld, deleteWorld, NotKeptHereError, openWorld } from './worlds';

/** The key y-indexeddb gives the first update it keeps: taken again, the write is refused. */
const TAKEN_KEY = 1;

/** Makes every write of an update to IndexedDB fail, as storage that is full or gone does. */
function failWrites(): void {
	const add = IDBObjectStore.prototype.add;
	IDBObjectStore.prototype.add = function (this: IDBObjectStore, value: unknown) {
		return add.call(this, value, TAKEN_KEY);
	};
	onTestFinished(() => {
		IDBObjectStore.prototype.add = add;
	});
}

describe('a world kept in this browser', () => {
	it('finishes a flush once the changes are written', async () => {
		const id = await createWorld('Kept');
		const world = await openWorld(id);
		onTestFinished(async () => {
			await world.close();
			await deleteWorld(id);
		});
		world.doc.getMap('test').set('coast', 'drawn');
		await expect(world.flush()).resolves.toBeUndefined();
	});

	// Regression: a write that failed went unseen, and the world was said to be saved.
	it('fails a flush after a write that failed, and every flush after it', async () => {
		const id = await createWorld('Not kept');
		const world = await openWorld(id);
		onTestFinished(async () => {
			await world.close();
			await deleteWorld(id);
		});
		failWrites();
		// y-indexeddb leaves the refused write's promise unhandled; that is not this test's failure.
		const refused = (event: PromiseRejectionEvent) => {
			if (event.reason instanceof DOMException && event.reason.name === 'ConstraintError')
				event.preventDefault();
		};
		window.addEventListener('unhandledrejection', refused);
		onTestFinished(() => {
			window.removeEventListener('unhandledrejection', refused);
		});
		world.doc.getMap('test').set('coast', 'drawn');
		await expect(world.flush()).rejects.toThrow(NotKeptHereError);
		await expect(world.flush()).rejects.toThrow(NotKeptHereError);
	});
});
