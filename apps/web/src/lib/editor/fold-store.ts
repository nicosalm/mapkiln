// Stored paint folds, one per world, so reopening a big world skips most of the fold. A
// snapshot is only a cache: losing or failing to read one costs time, never correctness.
import { createStore, del, get, set, type UseStore } from 'idb-keyval';

const DB_NAME = 'mapkiln:fold';
const STORE_NAME = 'snapshots';

export interface FoldStore {
	load(worldId: string): Promise<unknown>;
	save(worldId: string, snapshot: unknown): Promise<void>;
	remove(worldId: string): Promise<void>;
}

let store: UseStore | undefined;

function snapshots(): UseStore {
	store ??= createStore(DB_NAME, STORE_NAME);
	return store;
}

export const indexedDbFoldStore: FoldStore = {
	async load(worldId) {
		try {
			return await get(worldId, snapshots());
		} catch (error) {
			console.warn('Could not read the stored fold; folding from scratch', error);
			return undefined;
		}
	},
	async save(worldId, snapshot) {
		try {
			await set(worldId, snapshot, snapshots());
		} catch (error) {
			console.warn('Could not store the fold; the next open folds from scratch', error);
		}
	},
	async remove(worldId) {
		try {
			await del(worldId, snapshots());
		} catch (error) {
			console.warn('Could not remove the stored fold', error);
		}
	},
};
