import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
	createSession,
	InvalidCommandError,
	resizeWorld,
	setWorldSubtitle,
	setWorldUnits,
	WORLD_SIDE_M,
} from './commands';
import { cutOff, cutsOff, worldEdges } from './edges';
import { square, WORLD_INIT } from './test-world';
import { createWorldDoc, readMeta } from './world';

const KM = 1000;

function world() {
	const doc = createWorldDoc(WORLD_INIT);
	return { doc, session: createSession(doc, 'ada') };
}

/** Edges in whole kilometers, each side within what a world may run. */
const edgesArb = fc
	.record({
		x: fc.integer({ min: -8000, max: 8000 }),
		y: fc.integer({ min: -8000, max: 8000 }),
		w: fc.integer({ min: WORLD_SIDE_M.least / KM, max: WORLD_SIDE_M.most / KM }),
		h: fc.integer({ min: WORLD_SIDE_M.least / KM, max: WORLD_SIDE_M.most / KM }),
	})
	.map(({ x, y, w, h }) => ({
		minX: x * KM,
		minY: y * KM,
		maxX: (x + w) * KM,
		maxY: (y + h) * KM,
	}));

describe('the world’s edges', () => {
	it('lie about the origin for a world never resized', () => {
		expect(worldEdges(readMeta(world().doc).surface)).toEqual({
			minX: -4_000_000,
			minY: -2_000_000,
			maxX: 4_000_000,
			maxY: 2_000_000,
		});
	});

	it('move where a resize puts them, as one undo step that takes them back', () => {
		fc.assert(
			fc.property(edgesArb, (edges) => {
				const { doc, session } = world();
				const before = worldEdges(readMeta(doc).surface);
				resizeWorld(session, edges);
				expect(worldEdges(readMeta(doc).surface)).toEqual(edges);
				session.undo.undo();
				expect(worldEdges(readMeta(doc).surface)).toEqual(before);
			}),
		);
	});

	it('take no undo step where they would stay as they are', () => {
		const { doc, session } = world();
		resizeWorld(session, worldEdges(readMeta(doc).surface));
		expect(session.undo.undoStack).toHaveLength(0);
	});

	it('refuse a side shorter or longer than a world may run, or no number at all', () => {
		const { session } = world();
		const at = (side: number) => ({ minX: 0, minY: 0, maxX: side, maxY: 1_000_000 });
		expect(() => resizeWorld(session, at(WORLD_SIDE_M.least - KM))).toThrow(InvalidCommandError);
		expect(() => resizeWorld(session, at(WORLD_SIDE_M.most + KM))).toThrow(InvalidCommandError);
		expect(() => resizeWorld(session, at(Number.NaN))).toThrow(InvalidCommandError);
	});
});

describe('what an edge cuts off', () => {
	const drawn = {
		layers: {
			surface: [{ shape: [square(0, 0)] }],
			relief: [],
			cover: [{ shape: [square(900_000, 0)] }],
			political: [],
		},
		zones: [],
		points: [{ id: 'town', x: 950_000, y: 0 }],
		routes: [{ path: Float64Array.of(0, 0, 1_000_000, 0) }],
		entities: [
			{ id: 'town', x: 950_000, y: 0 },
			{ id: 'sea', x: -1_200_000, y: 0 },
		],
	} as unknown as Parameters<typeof cutOff>[0];

	it('is nothing while every stroke, place, road and name lies inside', () => {
		const wide = { minX: -2_000_000, minY: -1_000_000, maxX: 2_000_000, maxY: 1_000_000 };
		expect(cutsOff(cutOff(drawn, wide))).toBe(false);
	});

	it('counts each thing drawn past the edge once, a place’s name with its place', () => {
		const narrow = { minX: -500_000, minY: -1_000_000, maxX: 500_000, maxY: 1_000_000 };
		expect(cutOff(drawn, narrow)).toEqual({ strokes: 1, places: 1, roads: 1, names: 1 });
	});
});

describe('the world’s units', () => {
	it('are set as one undo step, and none where they are as they were', () => {
		const { doc, session } = world();
		setWorldUnits(session, 'km');
		expect(session.undo.undoStack).toHaveLength(0);
		setWorldUnits(session, 'mi');
		expect(readMeta(doc).units).toBe('mi');
		session.undo.undo();
		expect(readMeta(doc).units).toBe('km');
		expect(() => setWorldUnits(session, 'leagues' as never)).toThrow(InvalidCommandError);
	});
});

describe('the world’s weather frame', () => {
	it('holds every extent the world has had, so moving an edge in leaves it as it was', () => {
		fc.assert(
			fc.property(edgesArb, edgesArb, (first, second) => {
				const { doc, session } = world();
				const made = worldEdges(readMeta(doc).surface);
				expect(readMeta(doc).weather).toBeUndefined();
				resizeWorld(session, first);
				resizeWorld(session, second);
				const { weather } = readMeta(doc);
				for (const edges of [made, first, second]) {
					expect(weather?.minX).toBeLessThanOrEqual(edges.minX);
					expect(weather?.minY).toBeLessThanOrEqual(edges.minY);
					expect(weather?.maxX).toBeGreaterThanOrEqual(edges.maxX);
					expect(weather?.maxY).toBeGreaterThanOrEqual(edges.maxY);
				}
			}),
		);
	});
});

describe('the world’s subtitle', () => {
	it('is set trimmed and cleared by a blank, one undo step each, and kept to one short line', () => {
		const { doc, session } = world();
		setWorldSubtitle(session, '  The Western Kingdoms ');
		expect(readMeta(doc).subtitle).toBe('The Western Kingdoms');
		setWorldSubtitle(session, 'The Western Kingdoms');
		expect(session.undo.undoStack).toHaveLength(1);
		setWorldSubtitle(session, '   ');
		expect(readMeta(doc).subtitle).toBeUndefined();
		session.undo.undo();
		expect(readMeta(doc).subtitle).toBe('The Western Kingdoms');
		expect(() => setWorldSubtitle(session, 'x'.repeat(81))).toThrow(InvalidCommandError);
	});
});
