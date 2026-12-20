// The world the landing page's editor opens (PLAN D94): a starter continent from a fixed seed,
// kept in memory only. Nothing is written to this browser until the person takes it to the
// editor, and then it is kept as any new world is.
import { createSession, createWorldDoc, drawRoute, placePoint, readMeta } from '@map/doc';
import * as Y from 'yjs';
import { accountSession } from '../account/session.svelte';
import { worldBounds } from '../editor/derive-input';
import type { View } from '../editor/view';
import { rememberView } from '../editor/view-memory';
import { DEMO_PLACES, DEMO_SEED, DEMO_VIEW } from './demo-opening';
import {
	DEFAULT_WORLD_NAME,
	guestId,
	NEW_WORLD_INIT,
	type OpenWorld,
	paintStarter,
	registerWorld,
} from './worlds';

/** The engine's name for the landing page's world while it is open there; never a world's id. */
export const DEMO_WORLD_ID = 'landing-demo';

/**
 * The landing page's world as it stands and where it is looked at, kept while the tab is open:
 * going back to the page finds both as they were left, and the editor opens the world there.
 */
let kept: OpenWorld | undefined;
let lookedAt: View = DEMO_VIEW;

/** Ids of the landing page's places: fixed, as the rest of its world is. */
const PLACE_IDS = {
	capital: 'e_landing_capital',
	river: 'e_landing_river',
	road: 'f_landing_road',
} as const;

/** Puts the landing page's two settlements on its world, and the road between them. */
function placeDemoPlaces(doc: Y.Doc, author: string): void {
	const session = createSession(doc, author);
	const { capital, river, road } = DEMO_PLACES;
	for (const [key, place] of [
		['capital', capital],
		['river', river],
	] as const) {
		placePoint(session, {
			entityId: PLACE_IDS[key],
			featureId: `f_${PLACE_IDS[key]}`,
			kind: 'settlement',
			classId: place.classId,
			name: place.name,
			at: place.at,
			...('on' in place ? { anchor: place.on } : {}),
		});
	}
	drawRoute(session, {
		featureId: PLACE_IDS.road,
		classId: road.classId,
		path: new Float64Array([capital.at, ...road.through, river.at].flatMap(({ x, y }) => [x, y])),
		corridorM: road.corridorM,
		from: { point: PLACE_IDS.capital },
		to: { point: PLACE_IDS.river },
	});
	session.undo.destroy();
}

function makeDemoWorld(): OpenWorld {
	const doc = createWorldDoc({ ...NEW_WORLD_INIT, seed: DEMO_SEED });
	paintStarter(doc, guestId(), 0);
	placeDemoPlaces(doc, guestId());
	const now = Date.now();
	return {
		summary: { id: DEMO_WORLD_ID, name: DEFAULT_WORLD_NAME, createdAt: now, updatedAt: now },
		meta: readMeta(doc),
		doc,
		session: createSession(doc, accountSession.account?.id ?? guestId()),
		flush: async () => {},
		// The world outlives the editor that showed it: it is let go only once kept (`keepDemoWorld`).
		close: async () => {},
	};
}

/** The landing page's world, as it was left in this tab, or fresh. */
export function demoWorld(): OpenWorld {
	kept ??= makeDemoWorld();
	return kept;
}

/** Where the landing page's world is looked at. */
export function demoView(): View {
	return lookedAt;
}

export function lookAtDemo(view: View): void {
	lookedAt = view;
}

/**
 * Keeps the landing page's world, as it stands, as a new world of whoever is here, and gives
 * its id. The page starts from a fresh one after.
 */
export async function keepDemoWorld(): Promise<string> {
	const open = demoWorld();
	const copy = new Y.Doc();
	Y.applyUpdate(copy, Y.encodeStateAsUpdate(open.doc));
	const id = await registerWorld(copy, DEFAULT_WORLD_NAME);
	copy.destroy();
	rememberView(id, lookedAt, worldBounds(open.meta));
	if (kept === open) {
		kept = undefined;
		lookedAt = DEMO_VIEW;
	}
	return id;
}
