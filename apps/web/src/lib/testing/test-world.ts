// An open world for tests: a real document, nothing stored.
import { createSession, createWorldDoc, readMeta } from '@map/doc';
import { deriveMap } from '@map/engine';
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

/** An engine that derives on the spot, in the test's own thread. */
export const immediateEngine: Engine = {
	derive: async (_id, input) => deriveMap(input),
	close: async () => {},
};
