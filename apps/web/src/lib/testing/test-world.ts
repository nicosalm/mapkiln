// An open world for tests: a real document, nothing stored.
import { createSession, createWorldDoc, readMeta } from '@map/doc';
import {
	createCaches,
	type DeriveInput,
	deriveMap,
	type EngineCaches,
	nameCrowdedOut,
	nameHeldAt,
	peakOn,
	peakShown,
	pointStandingAt,
	polityStanding,
	roomiestOf,
	thingsAt,
	unnamedThings,
	zonesShown,
} from '@map/engine';
import { DEFAULT_TYPEFACE } from '@map/text';
import type { Engine } from '../editor/engine-client';
import { faces } from '../editor/faces';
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
/** What each world's map was last derived from. */
const inputs = new Map<string, DeriveInput>();

function cachesOf(worldId: string): EngineCaches {
	let kept = caches.get(worldId);
	if (!kept) {
		kept = createCaches();
		caches.set(worldId, kept);
	}
	return kept;
}

/** An engine that derives on the spot, in the test's own thread, setting names in the app's faces. */
export const immediateEngine: Engine = {
	derive: async (id, asked) => {
		const input = { ...asked, faces: await faces(asked.typeface ?? DEFAULT_TYPEFACE) };
		inputs.set(id, input);
		return deriveMap(input, cachesOf(id));
	},
	pick: async (id, x, y, pointing) => thingsAt(cachesOf(id).places, x, y, pointing),
	zones: async (id, stepM) => zonesShown(cachesOf(id).places, stepM),
	standing: async (id, strokes) => {
		const input = inputs.get(id);
		return input && polityStanding(input, strokes, cachesOf(id));
	},
	stand: async (id, at, reachM) => {
		const input = inputs.get(id);
		return input ? pointStandingAt(input, at, reachM, cachesOf(id)) : at;
	},
	holdName: async (id, taken) => {
		const input = inputs.get(id);
		return input && nameHeldAt(input, cachesOf(id), taken);
	},
	crowdedName: async (id, entityId) => {
		const input = inputs.get(id);
		return input && nameCrowdedOut(input, cachesOf(id), entityId);
	},
	roomiest: async (id, entityId) => {
		const input = inputs.get(id);
		return input && roomiestOf(input, cachesOf(id), entityId);
	},
	unnamed: async (id) => unnamedThings(cachesOf(id).places),
	peak: async (id, x, y) => {
		const input = inputs.get(id);
		return input && peakOn(input, cachesOf(id), x, y);
	},
	summit: async (id, peakId) => peakShown(cachesOf(id), peakId),
	close: async (id) => {
		caches.delete(id);
		inputs.delete(id);
	},
};

/**
 * An engine whose derives can be held back: while it holds, each waits its turn, so a test can
 * let an older map land after the world has gone on.
 */
export function heldEngine(): {
	engine: Engine;
	/** From now on every derive waits to be let through. */
	hold(): void;
	/** Lets the derive that has waited longest through. */
	next(): void;
	/** Lets every derive through, now and from now on. */
	free(): void;
} {
	const waiting: (() => void)[] = [];
	let holding = false;
	return {
		engine: {
			...immediateEngine,
			derive: async (id, input) => {
				if (holding) await new Promise<void>((resolve) => waiting.push(resolve));
				return immediateEngine.derive(id, input);
			},
		},
		hold: () => {
			holding = true;
		},
		next: () => waiting.shift()?.(),
		free: () => {
			holding = false;
			for (const through of waiting.splice(0)) through();
		},
	};
}
