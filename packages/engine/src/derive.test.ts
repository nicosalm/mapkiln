import { fantasyPack, inkStyle } from '@map/packs';
import type { Ring, SceneItem } from '@map/scene';
import { difference, FillRule } from 'clipper2-ts';
import { describe, expect, it } from 'vitest';
import type { AreaOp } from './areas';
import { createCaches, type DeriveInput, deriveMap, previewArea, previewStroke } from './derive';
import {
	archipelago,
	archipelagoWorld,
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
} from './fixtures';
import { pathsToRings, ringToPath } from './geometry';
import type { SurfaceOp } from './surface';
import { lift } from './terrain';
import { circle, op } from './test-fixtures';

const view = { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM };
const base = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack };
const LAND_ITEM_ID = 'land';
const STROKE_RADIUS_M = 200_000;
const CANDIDATE_CORRIDOR_M = 60_000;

function input(layers: Partial<DeriveInput['layers']>): DeriveInput {
	return { ...base, layers: { surface: [], relief: [], cover: [], ...layers } };
}

function landRings(ops: SurfaceOp[], caches = createCaches()) {
	return (
		deriveMap(input({ surface: ops }), caches).scene.items.find(
			(item) => item.id === LAND_ITEM_ID,
		) as Extract<SceneItem, { kind: 'path' }>
	).rings;
}

function toPaths(rings: readonly Ring[]) {
	return rings.map((ring) => ringToPath(ring, FIXTURE_FRAME.quantumM, 0));
}

function areaOp(cx: number, cy: number, radius: number, value: string | null): AreaOp {
	return { ...op(circle(cx, cy, radius)), value, corridorM: CANDIDATE_CORRIDOR_M };
}

function centroid(ring: Ring): [number, number] {
	let x = 0;
	let y = 0;
	const n = ring.length / 2;
	for (let i = 0; i < n; i++) {
		x += ring[i * 2] ?? 0;
		y += ring[i * 2 + 1] ?? 0;
	}
	return [x / n, y / n];
}

/** Even-odd point-in-rings, so lakes count as outside. */
function inside(rings: readonly Ring[], x: number, y: number): boolean {
	let crossings = 0;
	for (const ring of rings) {
		const n = ring.length / 2;
		for (let i = 0, j = n - 1; i < n; j = i++) {
			const xi = ring[i * 2] ?? 0;
			const yi = ring[i * 2 + 1] ?? 0;
			const xj = ring[j * 2] ?? 0;
			const yj = ring[j * 2 + 1] ?? 0;
			if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) crossings++;
		}
	}
	return crossings % 2 === 1;
}

describe('previewStroke', () => {
	const ops = archipelago().slice(0, 4);
	const candidate = {
		...op(circle(600_000, 700_000, STROKE_RADIUS_M)),
		corridorM: CANDIDATE_CORRIDOR_M,
	};

	it('shows exactly the land the committed stroke adds', () => {
		const caches = createCaches();
		const drawn = landRings(ops, caches);
		const preview = previewStroke(input({ surface: ops }), candidate, caches);

		const committed = landRings([...ops, { ...candidate, id: 'committed' }]);
		const expected = pathsToRings(
			difference(toPaths(committed), toPaths(drawn), FillRule.NonZero),
			FIXTURE_FRAME.quantumM,
		);
		expect(preview).toEqual(expected);
		expect(preview.length).toBeGreaterThan(0);
	});

	it('leaves the caches valid for the next real derive', () => {
		const caches = createCaches();
		deriveMap(input({ surface: ops }), caches);
		previewStroke(input({ surface: ops }), candidate, caches);
		expect(deriveMap(input({ surface: ops }), caches).scene).toEqual(
			deriveMap(input({ surface: ops })).scene,
		);
	});

	it('shows the land a water stroke removes', () => {
		const caches = createCaches();
		deriveMap(input({ surface: ops }), caches);
		const water = {
			...op(circle(-600_000, 0, STROKE_RADIUS_M), 'water'),
			corridorM: CANDIDATE_CORRIDOR_M,
		};
		expect(previewStroke(input({ surface: ops }), water, caches).length).toBeGreaterThan(0);
	});
});

describe('previewArea', () => {
	const world = archipelagoWorld();
	const forest = areaOp(-200_000, -100_000, STROKE_RADIUS_M, 'forest');

	it('shows exactly the forest a committed stroke adds', () => {
		const caches = createCaches();
		deriveMap(input(world), caches);
		const before = caches.areas.cover.drawn.get('forest') ?? [];
		const preview = previewArea(input(world), 'cover', forest, caches);

		const after = createCaches();
		deriveMap(input({ ...world, cover: [...world.cover, { ...forest, id: 'committed' }] }), after);
		const expected = difference(
			after.areas.cover.drawn.get('forest') ?? [],
			before,
			FillRule.NonZero,
		);
		const terrain = caches.terrain;
		if (!terrain) throw new Error('a derive leaves the terrain in the caches');
		// Previews are drawn on the terrain, lifted to where the ground is shown.
		expect(preview).toEqual(lift(terrain, pathsToRings(expected, FIXTURE_FRAME.quantumM)));
		expect(preview.length).toBeGreaterThan(0);
	});

	it('shows the area a clearing stroke removes, and keeps caches valid', () => {
		const caches = createCaches();
		deriveMap(input(world), caches);
		const clear = areaOp(-700_000, 150_000, STROKE_RADIUS_M, null);
		expect(previewArea(input(world), 'cover', clear, caches).length).toBeGreaterThan(0);
		expect(deriveMap(input(world), caches).scene).toEqual(deriveMap(input(world)).scene);
	});
});

describe('deriveMap with relief and cover', () => {
	const world = archipelagoWorld();
	const { scene } = deriveMap(input(world));
	const land = (scene.items.find((item) => item.id === LAND_ITEM_ID) as { rings: Ring[] }).rings;
	const marks = scene.items.filter((item) => item.kind === 'marks');

	it('raises relief as terrain and draws every painted cover class as marks', () => {
		const terrain = scene.items.filter((item) => item.layer === 'terrain');
		expect(terrain.some((item) => item.kind === 'raster')).toBe(true);
		expect(terrain.some((item) => item.kind === 'path' && item.rings.length > 0)).toBe(true);
		const classes = new Set(world.cover.map((op) => op.value).filter(Boolean));
		const styles = marks[0]?.kind === 'marks' ? marks[0].styles : [];
		expect(styles).toHaveLength(classes.size);
		const used = new Set(marks.flatMap((item) => item.marks.map((mark) => mark.style)));
		expect(used.size).toBe(classes.size);
		expect(marks.every((item) => item.layer === 'marks')).toBe(true);
	});

	it('keeps every glyph on land', () => {
		for (const item of marks) {
			for (const mark of item.marks) {
				const [x, y] = centroid(mark.body ?? mark.lines[0] ?? new Float64Array());
				expect(inside(land, x, y)).toBe(true);
			}
		}
	});

	it('records which strokes the terrain and marks came from', () => {
		const provenance = new Set(scene.items.flatMap((item) => item.provenance));
		for (const op of [...world.relief, ...world.cover]) {
			if (op.value !== null) expect(provenance.has(op.id)).toBe(true);
		}
	});

	/** Four full derives of the fixture world. */
	const SEVERAL_DERIVES_MS = 30_000;

	it('matches a fresh derive after edits, reusing tiles', { timeout: SEVERAL_DERIVES_MS }, () => {
		const caches = createCaches();
		deriveMap(input(world), caches);
		const edited = {
			...world,
			cover: [...world.cover, areaOp(300_000, 500_000, 120_000, 'forest')],
		};
		const computedBefore = caches.marks.computed;
		const reusedBefore = caches.marks.reused;
		expect(deriveMap(input(edited), caches).scene).toEqual(deriveMap(input(edited)).scene);
		expect(caches.marks.reused - reusedBefore).toBeGreaterThan(
			caches.marks.computed - computedBefore,
		);
		expect(deriveMap(input(world), caches).scene).toEqual(deriveMap(input(world)).scene);
	});

	it('draws nothing for classes the style does not know', () => {
		const unknown = { ...world, cover: [areaOp(-600_000, 0, STROKE_RADIUS_M, 'lava-field')] };
		const items = deriveMap(input(unknown)).scene.items;
		expect(items.some((item) => item.id.includes('lava-field'))).toBe(false);
	});
});
