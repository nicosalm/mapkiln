import { fantasyPack, type ReliefClass, terrainGenerator } from '@map/packs';
import { SURFACE_TILE_CELLS } from '@map/scene';
import type { Paths64 } from 'clipper2-ts';
import { describe, expect, it } from 'vitest';
import { ringToPath } from '../geometry';
import { circle, FRAME, METERS_PER_MM } from '../test-fixtures';
import { CoverCache, type CoverClass, coverTiles } from './cover';
import { HeightCache, type Heights, type HeightTile, heightfield } from './heightfield';

const ISLAND_RADIUS_M = 900_000;
const FOREST_RADIUS_M = 200_000;
const CELL_M = terrainGenerator.cellMm * METERS_PER_MM;
const TILE_M = CELL_M * SURFACE_TILE_CELLS;
const EDGE_M = 0.7 * METERS_PER_MM;
const options = {
	frame: FRAME,
	edgeM: EDGE_M,
	steepest: 0.06,
};
const disc = (x: number, y: number, radius: number): Paths64 => [
	ringToPath(circle(x, y, radius), FRAME.quantumM, 0),
];

function heightsOf(mountains: Paths64 = [], plateau: Paths64 = []): Heights {
	return heightfield(
		{
			land: disc(0, 0, ISLAND_RADIUS_M),
			relief: fantasyPack.relief.map((cls: ReliefClass) => ({
				cls,
				outline: cls.id === 'mountains' ? mountains : cls.id === 'plateau' ? plateau : [],
			})),
			generator: terrainGenerator,
			frame: FRAME,
			metersPerMm: METERS_PER_MM,
		},
		new HeightCache(),
	);
}

const forest = (outline: Paths64, overrides: Partial<CoverClass> = {}): CoverClass => ({
	amount: 1,
	maxHeightM: 1_500,
	outline,
	...overrides,
});

/** How densely trees stand at a world point, read from the tile that holds it. */
function at(cover: ReturnType<typeof coverTiles>, x: number, y: number): number {
	const i = Math.floor(x / CELL_M);
	const j = Math.floor(y / CELL_M);
	const ti = Math.floor(i / SURFACE_TILE_CELLS);
	const tj = Math.floor(j / SURFACE_TILE_CELLS);
	const values = cover.get(`${ti},${tj}`)?.canopy;
	return (
		values?.[(j - tj * SURFACE_TILE_CELLS) * SURFACE_TILE_CELLS + (i - ti * SURFACE_TILE_CELLS)] ??
		0
	);
}

const plains = heightsOf();

describe('cover', () => {
	const cover = coverTiles(
		plains,
		[forest(disc(0, 0, FOREST_RADIUS_M))],
		options,
		new CoverCache(),
	);

	it('stands on a plateau as densely as on the plain: its limit counts from the top', () => {
		const lifted = heightsOf([], disc(0, 0, FOREST_RADIUS_M * 1.5));
		const onTop = coverTiles(
			lifted,
			[forest(disc(0, 0, FOREST_RADIUS_M), { maxHeightM: 1_000 })],
			options,
			new CoverCache(),
		);
		expect(at(onTop, 0, 0)).toBeCloseTo(1);
	});

	it('covers what was painted in full, and nothing outside it', () => {
		expect(at(cover, 0, 0)).toBeCloseTo(1);
		expect(at(cover, FOREST_RADIUS_M + CELL_M * 2, 0)).toBe(0);
		expect(at(cover, 0, -FOREST_RADIUS_M - CELL_M * 2)).toBe(0);
	});

	it('fades in from the painted edge', () => {
		const rim = at(cover, FOREST_RADIUS_M - EDGE_M * 0.3, 0);
		const inner = at(cover, FOREST_RADIUS_M - EDGE_M * 1.5, 0);
		expect(rim).toBeGreaterThan(0);
		expect(rim).toBeLessThan(0.6);
		expect(inner).toBeCloseTo(1);
	});

	describe('where two classes share a boundary', () => {
		const HALF_WIDTH_M = 150_000;
		const HALF_HEIGHT_M = 120_000;
		/** A rectangle from x0 to x1, centered on the x axis. */
		const block = (x0: number, x1: number): Paths64 => [
			ringToPath(
				Float64Array.from([
					x0,
					-HALF_HEIGHT_M,
					x1,
					-HALF_HEIGHT_M,
					x1,
					HALF_HEIGHT_M,
					x0,
					HALF_HEIGHT_M,
				]),
				FRAME.quantumM,
				0,
			),
		];
		const NEAR_CELLS = 4;
		/** Rows along the middle stretch of the blocks, clear of their north and south edges. */
		const ROWS = Array.from({ length: 41 }, (_, k) => (k - 20) * 2 * CELL_M);
		/** Points across the boundary at x = 0. */
		function* acrossBoundary(): Generator<[number, number]> {
			for (const y of ROWS) {
				for (let k = -NEAR_CELLS; k < NEAR_CELLS; k++) yield [(k + 0.5) * CELL_M, y];
			}
		}

		it('meets forest and woodland with no bare gap, while the outer edge fades in', () => {
			const WOODLAND = 0.3;
			const cover = coverTiles(
				plains,
				[forest(block(-HALF_WIDTH_M, 0)), forest(block(0, HALF_WIDTH_M), { amount: WOODLAND })],
				options,
				new CoverCache(),
			);
			for (const [x, y] of acrossBoundary()) {
				expect(at(cover, x, y)).toBeGreaterThanOrEqual(WOODLAND - 1e-6);
			}
			// The outer edge fades in from bare ground: just inside it, trees stand thin.
			for (const y of ROWS) {
				const edge = at(cover, -HALF_WIDTH_M + CELL_M * 0.5, y);
				expect(edge).toBeGreaterThan(0);
				expect(edge).toBeLessThan(at(cover, -HALF_WIDTH_M + EDGE_M * 2, y));
			}
		});
	});

	it('thins out as the land climbs, and stops on steep ground', () => {
		const range = heightsOf(disc(0, 0, FOREST_RADIUS_M));
		const onRange = coverTiles(
			range,
			[forest(disc(0, 0, FOREST_RADIUS_M * 1.4))],
			options,
			new CoverCache(),
		);
		let covered = 0;
		let bare = 0;
		for (let k = -40; k <= 40; k++) {
			for (let l = -40; l <= 40; l++) {
				if (at(onRange, k * CELL_M, l * CELL_M) > 0.5) covered++;
				else bare++;
			}
		}
		// The core of the range is high and steep: mostly bare. Its skirts keep their trees.
		expect(bare).toBeGreaterThan(covered);
		expect(at(onRange, FOREST_RADIUS_M * 1.2, 0)).toBeGreaterThan(0.9);
	});

	it('returns the same result while nothing changes, and rebuilds only tiles near an edit', () => {
		const cache = new CoverCache();
		const classes = [forest(disc(0, 0, FOREST_RADIUS_M))];
		const first = coverTiles(plains, classes, options, cache);
		expect(coverTiles(plains, classes, options, cache)).toBe(first);
		const grown = [
			forest([...disc(0, 0, FOREST_RADIUS_M), ...disc(FOREST_RADIUS_M + TILE_M * 3, 0, 30_000)]),
		];
		const second = coverTiles(plains, grown, options, cache);
		const kept = [...second].filter(([id, tile]) => first.get(id) === tile);
		expect(kept.length).toBeGreaterThan(first.size * 0.8);
		expect(second.size).toBeGreaterThan(first.size);
	});

	it('keeps what was painted when only the ground changes, and gives what a fresh run gives', () => {
		const cache = new CoverCache();
		const classes = [forest(disc(0, 0, FOREST_RADIUS_M * 1.5), { maxHeightM: 4_000 })];
		const onPlains = coverTiles(plains, classes, options, cache);
		const painted = cache.spreadsComputed;
		expect(painted).toBe(onPlains.size);
		const range = heightsOf(disc(0, 0, FOREST_RADIUS_M));
		const onRange = coverTiles(range, classes, options, cache);
		// The ground rose under the trees: every tile there changed, and none was painted again.
		expect(cache.spreadsComputed).toBe(painted);
		expect([...onRange].some(([id, tile]) => onPlains.get(id) !== tile)).toBe(true);
		const fresh = coverTiles(range, classes, options, new CoverCache());
		expect(new Map(onRange)).toEqual(new Map(fresh));
	});

	it('leaves a tile the very tile it was where the ground beside it changed and its cover did not', () => {
		const cache = new CoverCache();
		const classes = [forest(disc(0, 0, FOREST_RADIUS_M * 1.5), { maxHeightM: 4_000 })];
		const onPlains = coverTiles(plains, classes, options, cache);
		// A range on some of the forest's tiles: those beside them read its first cells and no more.
		const range = heightsOf(disc(FOREST_RADIUS_M, 0, TILE_M / 4));
		const raised = [...range.tiles].filter(([id, tile]) => plains.tiles.get(id) !== tile);
		const beside = (ti: number, tj: number) =>
			raised.some(([, tile]) => Math.abs(tile.ti - ti) + Math.abs(tile.tj - tj) === 1);
		const onRange = coverTiles(range, classes, options, cache);
		let keptBeside = 0;
		for (const [id, tile] of onRange) {
			const was = onPlains.get(id);
			const same =
				was !== undefined && tile.canopy.every((amount, cell) => amount === was.canopy[cell]);
			expect(tile === was).toBe(same);
			expect(tile.fingerprint === was?.fingerprint).toBe(same);
			const [ti = 0, tj = 0] = id.split(',').map(Number);
			if (same && beside(ti, tj)) keptBeside += 1;
		}
		expect(keptBeside).toBeGreaterThan(0);
		expect(new Map(onRange)).toEqual(
			new Map(coverTiles(range, classes, options, new CoverCache())),
		);
	});

	// Every class was drawn as a mask over the whole region, and every tile read of it, on every
	// derive that changed the ground, whether or not any cover had been painted.
	it('draws a class’s mask once for as long as its outline stands, and gives what a fresh run gives', () => {
		const cache = new CoverCache();
		const woods = forest(disc(0, 0, FOREST_RADIUS_M), { maxHeightM: 4_000 });
		const scrub = forest(disc(FOREST_RADIUS_M * 3, 0, FOREST_RADIUS_M), { amount: 0.5 });
		coverTiles(plains, [woods, scrub], options, cache);
		expect(cache.masksDrawn).toBe(2);
		// The ground changes under them: neither mask is drawn again.
		const range = heightsOf(disc(0, 0, FOREST_RADIUS_M));
		const onRange = coverTiles(range, [woods, scrub], options, cache);
		expect(cache.masksDrawn).toBe(2);
		expect(new Map(onRange)).toEqual(
			new Map(coverTiles(range, [woods, scrub], options, new CoverCache())),
		);
		// One class is painted on within the region the masks lie on: only its mask is drawn again.
		const more = { ...scrub, outline: [...scrub.outline, ...disc(FOREST_RADIUS_M * 2, 0, 20_000)] };
		const grown = coverTiles(range, [woods, more], options, cache);
		expect(cache.masksDrawn).toBe(3);
		expect(new Map(grown)).toEqual(
			new Map(coverTiles(range, [woods, more], options, new CoverCache())),
		);
		// And back: what each tile reads of the masks is worked out anew, not taken from the last run.
		const back = coverTiles(range, [woods, scrub], options, cache);
		expect(new Map(back)).toEqual(new Map(onRange));
	});

	it('is nothing at all when nothing is painted', () => {
		expect(coverTiles(plains, [forest([])], options, new CoverCache()).size).toBe(0);
	});

	// Regression: a tile's window was padded by half of what judging room needs, so cover near
	// tile borders was judged with more room than it had, and edges jumped at the borders.
	it('does not depend on where tile borders fall across what was painted', () => {
		const SHIFT_CELLS = SURFACE_TILE_CELLS / 2;
		const still = coverTiles(
			plains,
			[forest(disc(0, 0, FOREST_RADIUS_M))],
			options,
			new CoverCache(),
		);
		const shifted = coverTiles(
			plains,
			[forest(disc(SHIFT_CELLS * CELL_M, 0, FOREST_RADIUS_M))],
			options,
			new CoverCache(),
		);
		expect(still.size).toBeGreaterThan(0);
		const reach = Math.ceil(FOREST_RADIUS_M / CELL_M) + 2;
		for (let j = -reach; j < reach; j += 3) {
			for (let i = -reach; i < reach; i += 3) {
				const x = (i + 0.5) * CELL_M;
				const y = (j + 0.5) * CELL_M;
				expect(at(shifted, x + SHIFT_CELLS * CELL_M, y)).toBeCloseTo(at(still, x, y), 2);
			}
		}
	});

	// Regression: slopes were read within the tile only, so along a tile's sides they came
	// out half as steep and a line of denser trees followed every tile border on a hillside.
	it('thins trees on a slope evenly, right up to a tile border', () => {
		const STEEPEST = 0.06;
		/** Steep enough to thin the trees, not to clear them. */
		const slope = STEEPEST * 0.75;
		const tiles = new Map<string, HeightTile>();
		for (let tj = -2; tj <= 1; tj++) {
			for (let ti = -2; ti <= 1; ti++) {
				const heights = new Float32Array(SURFACE_TILE_CELLS * SURFACE_TILE_CELLS);
				for (let lj = 0; lj < SURFACE_TILE_CELLS; lj++) {
					for (let li = 0; li < SURFACE_TILE_CELLS; li++) {
						const x = (ti * SURFACE_TILE_CELLS + li + 0.5) * CELL_M;
						heights[lj * SURFACE_TILE_CELLS + li] = 200 + (x + 2 * TILE_M) * slope;
					}
				}
				tiles.set(`${ti},${tj}`, {
					ti,
					tj,
					fingerprint: `slope ${ti},${tj}`,
					heights,
					inland: new Float32Array(heights.length).fill(4),
				});
			}
		}
		const hillside: Heights = { cellM: CELL_M, offshoreCells: 5, tiles };
		const cover = coverTiles(
			hillside,
			[forest(disc(0, 0, FOREST_RADIUS_M), { maxHeightM: 100_000 })],
			{ ...options, steepest: STEEPEST },
			new CoverCache(),
		);
		const inside = at(cover, CELL_M * 10.5, CELL_M * 10.5);
		expect(inside).toBeGreaterThan(0.1);
		expect(inside).toBeLessThan(0.9);
		// Cells on either side of the border at x = 0, and of the one at y = 0.
		for (const offset of [-1.5, -0.5, 0.5, 1.5]) {
			expect(at(cover, offset * CELL_M, CELL_M * 10.5)).toBeCloseTo(inside, 5);
			expect(at(cover, CELL_M * 10.5, offset * CELL_M)).toBeCloseTo(inside, 5);
		}
	});
});
