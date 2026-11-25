// What the engine worker keeps per world in IndexedDB so that reopening it skips most of the
// work: its paint fold and its derived scene; and its picture, for its card on the worlds
// page. A snapshot is only a cache: losing or failing to read one costs time, never
// correctness.
import { createStore, del, get, set, type UseStore } from 'idb-keyval';

const STORE_NAME = 'snapshots';

export interface SnapshotStore {
	load(worldId: string): Promise<unknown>;
	save(worldId: string, snapshot: unknown): Promise<void>;
	remove(worldId: string): Promise<void>;
}

/** A store in its own database; `what` names its snapshots in warnings. */
function indexedDbStore(database: string, what: string): SnapshotStore {
	let store: UseStore | undefined;
	const snapshots = (): UseStore => {
		store ??= createStore(database, STORE_NAME);
		return store;
	};
	return {
		async load(worldId) {
			try {
				return await get(worldId, snapshots());
			} catch (error) {
				console.warn(`Could not read the stored ${what}; it will be worked out again`, error);
				return undefined;
			}
		},
		async save(worldId, snapshot) {
			try {
				await set(worldId, snapshot, snapshots());
			} catch (error) {
				console.warn(`Could not store the ${what}; the next open works it out again`, error);
			}
		},
		async remove(worldId) {
			try {
				await del(worldId, snapshots());
			} catch (error) {
				console.warn(`Could not remove the stored ${what}`, error);
			}
		},
	};
}

/** A store that keeps nothing: every world is worked out anew. */
export const noStore: SnapshotStore = {
	load: async () => undefined,
	save: async () => {},
	remove: async () => {},
};

export const indexedDbFoldStore = indexedDbStore('mapkiln:fold', 'fold');
export const indexedDbSceneStore = indexedDbStore('mapkiln:scene', 'scene');
export const indexedDbPreviewStore = indexedDbStore('mapkiln:preview', 'picture');
