// An open world for tests: a real document, nothing stored.
import { createSession, createWorldDoc, readMeta } from '@map/doc';
import { createCaches, deriveMap, type EngineCaches, thingsAt } from '@map/engine';
import type { Engine } from '../editor/engine-client';
import { NEW_WORLD_INIT, type OpenWorld } from '../worlds/worlds';

export function testWorld(): OpenWorld {
	const doc = createWorldDoc(NEW_WORLD_INIT);
	return {
		summary: { id: 'world_test', name: 'Test', createdAt: 0, updatedAt: 0 },
		meta: readMeta(doc),
		doc,
		session: createSession(doc, 'tester'),
		flush: async () => {},
		close: async () => {},
	};
}

/** What the test engine keeps of each world, as the engine worker does. */
const caches = new Map<string, EngineCaches>();

function cachesOf(worldId: string): EngineCaches {
	let kept = caches.get(worldId);
	if (!kept) {
		kept = createCaches();
		caches.set(worldId, kept);
	}
	return kept;
}

/** An engine that derives on the spot, in the test's own thread. */
export const immediateEngine: Engine = {
	derive: async (id, input) => deriveMap(input, cachesOf(id)),
	pick: async (id, x, y, pointing) => thingsAt(cachesOf(id).places, x, y, pointing),
	close: async (id) => {
		caches.delete(id);
	},
};
