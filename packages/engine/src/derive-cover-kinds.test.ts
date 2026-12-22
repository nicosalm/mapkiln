import { fantasyPack, inkStyle } from '@map/packs';
import { SURFACE_MARGIN, SURFACE_SAMPLES, SURFACE_TILE_CELLS, type SurfaceItem } from '@map/scene';
import { describe, expect, it } from 'vitest';
import { createCaches, type DeriveInput, deriveMap } from './derive';
import { archipelagoWorld, FIXTURE_EXTENT, FIXTURE_FRAME, FIXTURE_METERS_PER_MM } from './fixtures';
import { strokeShape } from './stroke';

const KM = 1_000;
/** Open plain, south of the fixture's forest, and its lowland by the lake. */
const PLAIN_Y = 560;
const PLAIN: readonly (readonly [number, number])[] = [
	[-450, PLAIN_Y],
	[-300, PLAIN_Y],
];
/** One millimeter on paper inside a stroke's edge: past the edge of fields, and within the edge of sand. */
const INSIDE_EDGE_KM = 10;
/** A cover amount that is clearly neither none nor all. */
const PARTLY = { least: 0.1, most: 0.9 };
const LOW_AT = [-250, 20] as const;
const BRUSH_KM = 120;

const painted = (value: string, path: readonly (readonly [number, number])[], id = value) => ({
	id: `op_${id}`,
	value,
	corridorM: (BRUSH_KM * KM) / 2,
	roughness: 0,
	shape: strokeShape(
		path.map(([x, y]) => ({ x: x * KM, y: y * KM, pressure: 0.5 })),
		{ diameterM: BRUSH_KM * KM, pressureSensitive: false, closeDistanceM: 0 },
	),
});

const world = archipelagoWorld();
function input(cover: ReturnType<typeof painted>[]): DeriveInput {
	return {
		layers: { ...world, cover: [...world.cover, ...cover] },
		frame: FIXTURE_FRAME,
		view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
		content: fantasyPack,
		style: inkStyle,
	};
}

/** What a scene's surface holds at a point, of one of its fields. */
function heldAt(
	items: readonly { kind: string }[],
	field: 'canopy' | 'flat',
	x: number,
	y: number,
) {
	for (const item of items as SurfaceItem[]) {
		if (item.kind !== 'surface') continue;
		const i = Math.floor((x * KM) / item.cellM) - item.ti * SURFACE_TILE_CELLS;
		const j = Math.floor((y * KM) / item.cellM) - item.tj * SURFACE_TILE_CELLS;
		if (i < 0 || j < 0 || i >= SURFACE_TILE_CELLS || j >= SURFACE_TILE_CELLS) continue;
		return item[field]?.[(j + SURFACE_MARGIN) * SURFACE_SAMPLES + i + SURFACE_MARGIN] ?? 0;
	}
	throw new Error('no tile holds the point');
}

describe('cover that is not trees', () => {
	it('is carried apart from trees and from low ground: farmland and dunes as less than none', () => {
		const { scene } = deriveMap(input([painted('farmland', PLAIN)]));
		expect(heldAt(scene.items, 'canopy', -380, 560)).toBeCloseTo(-1);
		const sandy = deriveMap(input([painted('dunes', PLAIN)])).scene;
		expect(heldAt(sandy.items, 'canopy', -380, 560)).toBe(0);
		expect(heldAt(sandy.items, 'flat', -380, 560)).toBeCloseTo(-1);
	});

	// Regression: dunes ended at a hard line, because sand used the narrow edge that trees and fields use.
	it('fades sand in over a wider edge than fields: a millimeter inside the stroke, dunes are partly sand', () => {
		const insideEdge = [-380, PLAIN_Y - BRUSH_KM / 2 + INSIDE_EDGE_KM] as const;
		const sandy = deriveMap(input([painted('dunes', PLAIN)])).scene;
		const sand = -heldAt(sandy.items, 'flat', ...insideEdge);
		expect(sand).toBeGreaterThan(PARTLY.least);
		expect(sand).toBeLessThan(PARTLY.most);
		const farmed = deriveMap(input([painted('farmland', PLAIN)])).scene;
		expect(heldAt(farmed.items, 'canopy', ...insideEdge)).toBeCloseTo(-1);
		// The middle of the stroke is all sand.
		expect(heldAt(sandy.items, 'flat', -380, PLAIN_Y)).toBeCloseTo(-1);
	});

	it('takes the place of the trees it is painted over, as any cover does', () => {
		const wood = [-750, 260] as const;
		const plain = deriveMap(input([])).scene;
		expect(heldAt(plain.items, 'canopy', ...wood)).toBeGreaterThan(0.5);
		const { scene } = deriveMap(input([painted('farmland', [wood, [-740, 262]])]));
		expect(heldAt(scene.items, 'canopy', ...wood)).toBeCloseTo(-1);
	});

	it('lets dunes lie over low ground, whose tone they hide', () => {
		const plain = deriveMap(input([])).scene;
		const low = heldAt(plain.items, 'flat', ...LOW_AT);
		const { scene } = deriveMap(input([painted('dunes', [LOW_AT, [-249, 21]])]));
		expect(low).toBeGreaterThanOrEqual(0);
		expect(heldAt(scene.items, 'flat', ...LOW_AT)).toBeLessThan(0);
	});

	it('is kept as a fresh one is made, stroke after stroke', () => {
		const caches = createCaches();
		const strokes = [
			painted('farmland', PLAIN),
			painted('dunes', [[-350, 560]]),
			painted('forest', [[-300, 600]], 'more'),
		];
		for (let count = 0; count <= strokes.length; count++) {
			const kept = deriveMap(input(strokes.slice(0, count)), caches).scene.items;
			const fresh = deriveMap(input(strokes.slice(0, count))).scene.items;
			expect(kept.length).toBe(fresh.length);
			(fresh as SurfaceItem[]).forEach((item, k) => {
				const other = (kept as SurfaceItem[])[k];
				if (other?.canopy && item.canopy) expect(other.canopy).toEqual(item.canopy);
				expect(Boolean(other?.canopy)).toBe(Boolean(item.canopy));
				expect(other?.flat).toEqual(item.flat);
			});
		}
	});

	it('has a way to be shown for every kind the pack offers', () => {
		expect(new Set(fantasyPack.cover.map(({ of }) => of ?? 'trees'))).toEqual(
			new Set(['trees', 'fields', 'sand']),
		);
	});
});
