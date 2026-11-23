import { fantasyPack, inkStyle, type ReliefClass, terrainGenerator } from '@map/packs';
import { describe, expect, it } from 'vitest';
import { groundY } from '../derive';
import { ringToPath } from '../geometry';
import { circle, FRAME, METERS_PER_MM } from '../test-fixtures';
import { drape } from './drape';
import { HeightCache, heightfield, maxHeightM, TERRAIN_TILE_CELLS } from './heightfield';
import { terrainView, ViewCache } from './view';

const ISLAND_RADIUS_M = 900_000;
const RANGE_RADIUS_M = 220_000;
const mountains = fantasyPack.relief.find((cls) => cls.id === 'mountains') as ReliefClass;
const land = [ringToPath(circle(0, 0, ISLAND_RADIUS_M), FRAME.quantumM, 0)];
const range = [ringToPath(circle(0, 0, RANGE_RADIUS_M), FRAME.quantumM, 0)];

function build(
	relief = [{ cls: mountains, outline: range }],
	caches = { h: new HeightCache(), v: new ViewCache() },
) {
	const heights = heightfield(
		{ land, relief, generator: terrainGenerator, frame: FRAME, metersPerMm: METERS_PER_MM },
		caches.h,
	);
	const view = terrainView(
		heights,
		heights.tileIndexes(),
		{
			style: inkStyle.terrain,
			metersPerMm: METERS_PER_MM,
			maxHeightM: maxHeightM(terrainGenerator, fantasyPack.relief),
		},
		caches.v,
	);
	return { heights, view, caches };
}

const { heights, view } = build();

describe('heightfield', () => {
	it('is flat at sea level off the land, low on plains, high in the range', () => {
		expect(heights.sample(ISLAND_RADIUS_M * 1.5, 0)).toBe(0);
		const plain = heights.sample(-ISLAND_RADIUS_M * 0.6, 0);
		expect(plain).toBeGreaterThan(0);
		expect(plain).toBeLessThan(terrainGenerator.landRiseM + terrainGenerator.lowlandNoiseM);
		const peak = Math.max(
			...Array.from({ length: 21 }, (_, k) => heights.sample((k - 10) * 10_000, 0)),
		);
		expect(peak).toBeGreaterThan(mountains.peakM / 2);
	});

	it('is the same with warm caches, and recomputes only tiles near an edit', () => {
		const warm = build();
		const smaller = [
			{
				cls: mountains,
				outline: [ringToPath(circle(0, 0, RANGE_RADIUS_M * 0.8), FRAME.quantumM, 0)],
			},
		];
		const computedBefore = warm.caches.h.computed;
		const edited = build(smaller, warm.caches).heights;
		const fresh = build(smaller).heights;
		for (let i = -50; i <= 50; i += 7) {
			for (let j = -50; j <= 50; j += 7)
				expect(edited.at(i * 9, j * 9)).toBe(fresh.at(i * 9, j * 9));
		}
		const changed = warm.caches.h.computed - computedBefore;
		expect(changed).toBeGreaterThan(0);
		expect(changed).toBeLessThan(heights.tileIndexes().length);
	});
});

describe('tilted view', () => {
	it('draws flat ground where it lies, and lifts high ground up the page', () => {
		const flat = view.place(-ISLAND_RADIUS_M * 0.6, 0);
		expect(flat.visible).toBe(true);
		expect(flat.liftM).toBeLessThan(view.pixelM * 2 * (terrainGenerator.landRiseM / 100));
		expect(view.liftAt(0, 0)).toBeGreaterThan(view.liftAt(-ISLAND_RADIUS_M * 0.6, 0) * 5);
	});

	it('hides ground behind nearer ridges, and shows the plain in front of the range', () => {
		expect(view.place(0, RANGE_RADIUS_M * 1.05).visible).toBe(true);
		// Terrain hides only what lies within its lift behind it: valleys inside the range.
		const insideRange = Array.from({ length: 40 }, (_, k) => RANGE_RADIUS_M * (0.9 - k * 0.045));
		expect(insideRange.some((y) => !view.place(0, y).visible)).toBe(true);
	});

	it('outlines the range where it folds out of sight, and nowhere on the plains', () => {
		const outlines = [...view.tiles.values()].flatMap((tile) => tile.outlines);
		expect(outlines.length).toBeGreaterThan(0);
		for (const line of outlines) {
			for (let i = 0; i + 1 < line.length; i += 2) {
				const x = line[i] ?? 0;
				expect(Math.abs(x)).toBeLessThan(RANGE_RADIUS_M * 1.2);
			}
		}
	});

	it('points at the ground a pointer is over, lifted or not', () => {
		const surface = {
			cellM: view.pixelM,
			tileCells: TERRAIN_TILE_CELLS * Math.round(heights.cellM / view.pixelM),
			tiles: [...view.tiles.values()].map(({ ti, tj, seenY }) => ({ ti, tj, seenY })),
		};
		for (const [x, y] of [
			[-ISLAND_RADIUS_M * 0.6, 0],
			[30_000, RANGE_RADIUS_M * 0.5],
		] as const) {
			const pageY = y - view.liftAt(x, y);
			expect(Math.abs(groundY(surface, x, pageY) - y)).toBeLessThan(view.pixelM * 3);
		}
	});
});

describe('drape', () => {
	it('leaves lines on open water untouched and cuts lines behind the range', () => {
		const sea = Float64Array.from([ISLAND_RADIUS_M * 1.2, 0, ISLAND_RADIUS_M * 1.3, 0]);
		const [kept] = drape(view, sea, false);
		expect(kept?.[0]).toBeCloseTo(ISLAND_RADIUS_M * 1.2);
		expect(kept?.at(-1)).toBeCloseTo(0);
		const across = Float64Array.from([0, -RANGE_RADIUS_M * 2, 0, RANGE_RADIUS_M * 2]);
		expect(drape(view, across, false).length).toBeGreaterThan(1);
	});
});
