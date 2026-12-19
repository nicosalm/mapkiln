import {
	createSession,
	createWorldDoc,
	readMeta,
	type readWorld,
	WORLD_SIDE_M,
	worldEdges,
} from '@map/doc';
import type { Bounds } from '@map/scene';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { NEW_WORLD_INIT } from '../worlds/worlds';
import { EdgeEditing, edgesDragged, FREE_STEP_M, GRIPS } from './edge-editing.svelte';

const STEP_M = 500_000;
const EAST = { x: 1, y: 0 } as const;
const NORTH = { x: 0, y: -1 } as const;

const drawnAt = (x: number) =>
	({
		layers: { surface: [], relief: [], cover: [], political: [] },
		zones: [],
		points: [{ id: 'town', x, y: 0 }],
		routes: [],
		entities: [{ id: 'town', x, y: 0 }],
	}) as unknown as ReturnType<typeof readWorld>;

function editing(drawn = drawnAt(0)) {
	const doc = createWorldDoc(NEW_WORLD_INIT);
	const session = createSession(doc, 'ada');
	const edges = new EdgeEditing({
		session,
		canEdit: true,
		get bounds() {
			return worldEdges(readMeta(doc).surface);
		},
		stepM: STEP_M,
		drawn,
	});
	return { doc, session, edges, bounds: () => worldEdges(readMeta(doc).surface) };
}

describe('an edge dragged', () => {
	const world: Bounds = { minX: -4_000_000, minY: -2_000_000, maxX: 4_000_000, maxY: 2_000_000 };

	it('lands on the nearest line of the grid, and moves only its own side', () => {
		const dragged = edgesDragged(world, EAST, { x: 2_740_000, y: 123 }, STEP_M);
		expect(dragged).toEqual({ ...world, maxX: 2_500_000 });
		expect(edgesDragged(world, EAST, { x: 2_740_000, y: 0 }, FREE_STEP_M).maxX).toBe(2_740_000);
	});

	it('keeps every side within what a world may run, however far it is dragged', () => {
		fc.assert(
			fc.property(
				fc.constantFrom(...GRIPS),
				fc.double({ min: -1e9, max: 1e9, noNaN: true }),
				fc.double({ min: -1e9, max: 1e9, noNaN: true }),
				(grip, x, y) => {
					const next = edgesDragged(world, grip, { x, y }, STEP_M);
					for (const side of [next.maxX - next.minX, next.maxY - next.minY]) {
						expect(side).toBeGreaterThanOrEqual(WORLD_SIDE_M.least);
						expect(side).toBeLessThanOrEqual(WORLD_SIDE_M.most);
					}
				},
			),
		);
	});
});

describe('resizing the world', () => {
	it('sets edges that cut off nothing at once, as one undo step', () => {
		const { edges, session, bounds } = editing();
		const before = bounds();
		edges.drag(EAST, { x: 3_000_000, y: 0 }, true);
		expect(edges.shown.maxX).toBe(3_000_000);
		edges.release();
		expect(bounds().maxX).toBe(3_000_000);
		expect(edges.draft).toBeUndefined();
		session.undo.undo();
		expect(bounds()).toEqual(before);
	});

	it('asks before edges that would hide what is drawn, and sets them only once confirmed', () => {
		const { edges, bounds } = editing(drawnAt(3_200_000));
		const before = bounds();
		edges.drag(EAST, { x: 3_000_000, y: 0 }, true);
		expect(edges.cut).toEqual({ strokes: 0, places: 1, roads: 0, names: 0 });
		edges.release();
		expect(edges.asked?.cut.places).toBe(1);
		expect(bounds()).toEqual(before);
		edges.cancel();
		expect(edges.shown).toEqual(before);
		edges.drag(EAST, { x: 3_000_000, y: 0 }, true);
		edges.release();
		edges.confirm();
		expect(bounds().maxX).toBe(3_000_000);
	});

	it('changes nothing, and asks nothing, when a grip is let go past a limit', () => {
		const { edges, bounds } = editing(drawnAt(0));
		const before = bounds();
		edges.drag(EAST, { x: before.minX + 1, y: 0 }, true);
		expect(edges.beyond).toBe('least');
		expect(edges.shown.maxX - edges.shown.minX).toBe(WORLD_SIDE_M.least);
		expect(edges.release()).toBe('least');
		expect(edges.asked).toBeUndefined();
		expect(bounds()).toEqual(before);
		edges.drag(EAST, { x: before.minX + 2 * WORLD_SIDE_M.most, y: 0 }, true);
		expect(edges.release()).toBe('most');
		expect(bounds()).toEqual(before);
	});

	it('moves a side one line of the grid outward or inward for a key', () => {
		const { edges, bounds } = editing();
		const before = bounds();
		edges.nudge(NORTH, 1);
		expect(bounds().minY).toBe(before.minY - STEP_M);
		edges.nudge(NORTH, -2);
		expect(bounds().minY).toBe(before.minY + STEP_M);
	});
});
