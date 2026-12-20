import { readWorld } from '@map/doc';
import { describe, expect, it, vi } from 'vitest';
import { rememberedView } from '../editor/view-memory';
import { demoWorld, keepDemoWorld, lookAtDemo } from './demo';
import { DEMO_PLACES, DEMO_VIEW } from './demo-opening';
import { findWorld } from './world-list';
import { openWorld } from './worlds';

vi.mock('./cloud', async (importOriginal) => ({
	...(await importOriginal<typeof import('./cloud')>()),
	signedIn: async () => undefined,
}));

describe('the landing page’s world', () => {
	it('is one world while the tab is open: a starter continent with its two settlements and the road between them', () => {
		const world = demoWorld();
		expect(demoWorld()).toBe(world);
		const { layers, points, routes, entities } = readWorld(world.doc);
		expect(layers.surface.length).toBeGreaterThan(0);
		expect(entities.map(({ name }) => name).toSorted()).toEqual(
			[DEMO_PLACES.capital.name, DEMO_PLACES.river.name].toSorted(),
		);
		expect(points).toHaveLength(2);
		expect(routes).toHaveLength(1);
		// What the page opens with is no step of the visitor's to undo.
		expect(world.session.undo.undoStack).toHaveLength(0);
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
