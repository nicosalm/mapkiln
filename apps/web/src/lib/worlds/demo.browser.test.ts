import { readWorld } from '@map/doc';
import { describe, expect, it, vi } from 'vitest';
import { rememberedView } from '../editor/view-memory';
import { demoWorld, keepDemoWorld, lookAtDemo } from './demo';
import { DEMO_VIEW } from './demo-opening';
import { findWorld } from './world-list';
import { openWorld } from './worlds';

/** What an account and a browser's guest are both known by. */
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/;

vi.mock('./cloud', async (importOriginal) => ({
	...(await importOriginal<typeof import('./cloud')>()),
	signedIn: async () => undefined,
}));

describe('the landing page’s world', () => {
	it('is one world while the tab is open: an island with towns, roads and a realm, and nothing to undo', () => {
		const world = demoWorld();
		expect(demoWorld()).toBe(world);
		const { layers, points, routes, polities, quarantined } = readWorld(world.doc);
		expect(layers.surface.length).toBeGreaterThan(0);
		expect(points.length).toBeGreaterThan(0);
		expect(routes.length).toBeGreaterThan(0);
		expect(polities).toHaveLength(1);
		expect(quarantined).toEqual([]);
		// What the page opens with is no step of the visitor's to undo.
		expect(world.session.undo.undoStack).toHaveLength(0);
	});

	// Every visitor is sent it: whoever made it is named in none of its strokes.
	it('is signed by no account', () => {
		const { doc } = demoWorld();
		const { layers } = readWorld(doc);
		expect(layers.surface.length).toBeGreaterThan(0);
		const written = JSON.stringify([...doc.share.values()].map((part) => part.toJSON()));
		expect(written).toContain(layers.surface[0]?.id);
		expect(written).not.toMatch(UUID);
	});

	it('is kept, as it stands and where it was looked at, as a guest’s world, and the page starts afresh', async () => {
		const world = demoWorld();
		const lookedAt = { ...DEMO_VIEW, magnification: DEMO_VIEW.magnification + 1 };
		lookAtDemo(lookedAt);
		const id = await keepDemoWorld();
		expect(await findWorld(id)).toMatchObject({ id });
		const kept = await openWorld(id);
		expect(readWorld(kept.doc).layers).toEqual(readWorld(world.doc).layers);
		expect(rememberedView(id)).toMatchObject(lookedAt);
		await kept.close();
		expect(demoWorld()).not.toBe(world);
	});
});
