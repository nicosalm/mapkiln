import {
	fantasyPack,
	inkStyle,
	type ReliefClass,
	type TerrainGenerator,
	terrainGenerator,
} from '@map/packs';
import { groundSource, SURFACE_TILE_CELLS, seenGroundY } from '@map/scene';
import type { Paths64 } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ringToPath } from '../geometry';
import { circle, FRAME, METERS_PER_MM } from '../test-fixtures';
import {
	HeightCache,
	type HeightInput,
	type Heights,
	heightfield,
	maxHeightM,
	reliefSettledCells,
} from './heightfield';
import { SurfaceCache, surfaceItems } from './surface';

const ISLAND_RADIUS_M = 900_000;
const RANGE_RADIUS_M = 220_000;
const CELL_M = terrainGenerator.cellMm * METERS_PER_MM;
const TILE_M = CELL_M * SURFACE_TILE_CELLS;
/** A disc a tile wide, with half a tile around it, lies on at most this many tiles. */
const REACHED_AT_MOST = 9;
/** Ground this high stands only in a range. */
const PEAKS_ABOVE_M = 1_500;
const LIFT_PER_M = (inkStyle.terrain.liftMmPerKm / 1000) * METERS_PER_MM;
const classOf = (id: string) => fantasyPack.relief.find((cls) => cls.id === id) as ReliefClass;
const mountains = classOf('mountains');
const hills = classOf('hills');
const lowland = classOf('lowland');
const marsh = classOf('marsh');
const plateau = classOf('plateau');
const disc = (x: number, y: number, radius: number): Paths64 => [
	ringToPath(circle(x, y, radius), FRAME.quantumM, 0),
];
/** A rectangle, by its west, north, east and south sides. */
const block = (west: number, north: number, east: number, south: number): Paths64 => [
	ringToPath(
		Float64Array.from([west, north, east, north, east, south, west, south]),
		FRAME.quantumM,
		0,
	),
];
/** A disc around the origin with a round hole in its middle. */
const ringOf = (radius: number, within: number): Paths64 => [
	...disc(0, 0, radius),
	...disc(0, 0, within).map((path) => [...path].reverse()),
];
const land = disc(0, 0, ISLAND_RADIUS_M);

interface Painted {
	mountains?: Paths64;
	hills?: Paths64;
	lowland?: Paths64;
	marsh?: Paths64;
	plateau?: Paths64;
	/** The ground a plateau holds up under relief painted over it. */
	under?: Paths64;
}

function heightsOf(
	painted: Painted,
	cache = new HeightCache(),
	generator: TerrainGenerator = terrainGenerator,
): Heights {
	return heightfield(
		{
			land,
			relief: [
				{ cls: mountains, outline: painted.mountains ?? [] },
				{ cls: hills, outline: painted.hills ?? [] },
				{ cls: lowland, outline: painted.lowland ?? [] },
				{ cls: marsh, outline: painted.marsh ?? [] },
				{ cls: plateau, outline: painted.plateau ?? [], under: painted.under ?? [] },
			],
			generator,
			frame: FRAME,
			metersPerMm: METERS_PER_MM,
		},
		cache,
	);
}

function terrainOf(heights: Heights) {
	const everywhere = {
		minX: -ISLAND_RADIUS_M,
		minY: -ISLAND_RADIUS_M,
		maxX: ISLAND_RADIUS_M,
		maxY: ISLAND_RADIUS_M,
	};
	const cache = new SurfaceCache();
	const sources = { ground: [{ id: 'op', bounds: everywhere }], cover: [], political: [] };
	const surface = surfaceItems(
		heights,
		{ trees: new Map(), fields: new Map(), sand: new Map() },
		new Map(),
		sources,
		{ groundM: 0, politicalM: 0 },
		cache,
	);
	return { surface, terrain: groundSource(surface, heights.sea) };
}

/** Height at every cell center within `radius` of the origin, by cell index. */
function cells(heights: Heights, radius: number): Map<string, number> {
	const { terrain } = terrainOf(heights);
	const reach = Math.ceil(radius / CELL_M);
	const out = new Map<string, number>();
	for (let j = -reach; j < reach; j++) {
		for (let i = -reach; i < reach; i++) {
			out.set(`${i},${j}`, terrain.heightAt((i + 0.5) * CELL_M, (j + 0.5) * CELL_M));
		}
	}
	return out;
}

const range = heightsOf({ mountains: disc(0, 0, RANGE_RADIUS_M) });
const { surface, terrain } = terrainOf(range);
/** Relief this far inside a painted edge no longer depends on where the edge is. */
const settledM = reliefSettledCells(terrainGenerator) * CELL_M;
/**
 * A peak's own slope is steepened by at most this much, where its folds and the ramp at a
 * range's edge add up.
 */
const STEEPEST_OF_PEAK = 3.5;

describe('heightfield', () => {
	it('is flat at sea level off the land, low on plains, high in the range', () => {
		expect(terrain.heightAt(ISLAND_RADIUS_M * 1.5, 0)).toBe(0);
		const plain = terrain.heightAt(-ISLAND_RADIUS_M * 0.6, 0);
		expect(plain).toBeGreaterThan(0);
		expect(plain).toBeLessThan(
			terrainGenerator.bankM + terrainGenerator.landRiseM + terrainGenerator.lowlandNoiseM,
		);
		const tallest = Math.max(...cells(range, RANGE_RADIUS_M).values());
		expect(tallest).toBeGreaterThan(terrainGenerator.peakM / 2);
		expect(tallest).toBeLessThanOrEqual(maxHeightM(terrainGenerator));
	});

	it('has no step anywhere: neighboring cells differ by a bounded slope', () => {
		const peakReachM =
			terrainGenerator.peakSpacingMm * terrainGenerator.peakReachOfSpacing * METERS_PER_MM;
		const steepest = (terrainGenerator.peakM / peakReachM) * CELL_M * STEEPEST_OF_PEAK;
		const heights = cells(range, RANGE_RADIUS_M * 1.2);
		for (const [key, height] of heights) {
			const [i = 0, j = 0] = key.split(',').map(Number);
			for (const neighbor of [`${i + 1},${j}`, `${i},${j + 1}`]) {
				const other = heights.get(neighbor);
				if (other !== undefined) expect(Math.abs(other - height)).toBeLessThan(steepest);
			}
		}
	});

	it('rises from the painted edge: nothing outside it, foothills just inside', () => {
		const plains = heightsOf({});
		const flat = terrainOf(plains).terrain;
		for (let turn = 0; turn < 12; turn++) {
			const angle = (turn / 12) * Math.PI * 2;
			const at = (radius: number) => [Math.cos(angle) * radius, Math.sin(angle) * radius] as const;
			const [ox, oy] = at(RANGE_RADIUS_M + CELL_M * 3);
			expect(terrain.heightAt(ox, oy)).toBeCloseTo(flat.heightAt(ox, oy), 3);
			const [ix, iy] = at(RANGE_RADIUS_M - CELL_M * 2);
			const added = terrain.heightAt(ix, iy) - flat.heightAt(ix, iy);
			expect(added).toBeGreaterThanOrEqual(0);
			expect(added).toBeLessThan(terrainGenerator.peakM * 0.1);
		}
	});

	it('keeps peaks where they are: repainting wider changes nothing deep inside', () => {
		const core = CELL_M * 30;
		const before = cells(heightsOf({ mountains: disc(0, 0, core + settledM) }), core);
		const after = cells(heightsOf({ mountains: disc(0, 0, (core + settledM) * 1.2) }), core);
		for (const [key, height] of before) {
			const [i = 0, j = 0] = key.split(',').map(Number);
			const distance = Math.sqrt((i + 0.5) ** 2 + (j + 0.5) ** 2) * CELL_M;
			if (distance < core) expect(after.get(key)).toBe(height);
		}
	});

	// Regression: a hill on the edge of a range was sharpened into one of the range's peaks, and
	// stood up to 280 m lower on that side.
	it('lets mountains rise out of the hills around them, never out of a trough', () => {
		// The rolling ground between hills gives way to a range, so it is left out.
		const level = { ...terrainGenerator, hillM: 0 };
		const around = disc(0, 0, RANGE_RADIUS_M * 1.6);
		const hillsOnly = heightsOf({ hills: around }, new HeightCache(), level);
		const both = heightsOf(
			{ hills: around, mountains: disc(0, 0, RANGE_RADIUS_M) },
			new HeightCache(),
			level,
		);
		const lower = cells(hillsOnly, RANGE_RADIUS_M * 1.5);
		const upper = cells(both, RANGE_RADIUS_M * 1.5);
		for (const [key, height] of lower) {
			expect(upper.get(key) ?? 0).toBeGreaterThan(height - 0.01);
		}
	});

	it('does not reshape one class when another is first painted far away', () => {
		const withHills = heightsOf({
			mountains: disc(0, 0, RANGE_RADIUS_M),
			hills: disc(-600_000, 0, 60_000),
		});
		const before = cells(range, RANGE_RADIUS_M);
		const after = cells(withHills, RANGE_RADIUS_M);
		for (const [key, height] of before) expect(after.get(key)).toBe(height);
	});

	it('is the same with warm caches, and recomputes only tiles near an edit', () => {
		const cache = new HeightCache();
		heightsOf({ mountains: disc(0, 0, RANGE_RADIUS_M) }, cache);
		const computedBefore = cache.computed;
		const smaller = { mountains: disc(0, 0, RANGE_RADIUS_M * 0.8) };
		const edited = heightsOf(smaller, cache);
		const fresh = heightsOf(smaller);
		for (const [id, tile] of fresh.tiles) {
			expect(edited.tiles.get(id)?.heights).toEqual(tile.heights);
		}
		const changed = cache.computed - computedBefore;
		expect(changed).toBeGreaterThan(0);
		expect(changed).toBeLessThan(fresh.tiles.size);
	});
});

describe('a heightfield kept from one derive to the next', () => {
	it('recomputes only the tiles a stroke reaches, not the range beside it', () => {
		const cache = new HeightCache();
		const before = heightsOf({ mountains: disc(0, 0, RANGE_RADIUS_M) }, cache);
		const computedBefore = cache.computed;
		// Hills a tile and a half clear of the range, and smaller than a tile themselves.
		const hillsAt = RANGE_RADIUS_M + TILE_M * 2;
		const after = heightsOf(
			{ mountains: disc(0, 0, RANGE_RADIUS_M), hills: disc(hillsAt, 0, TILE_M / 2) },
			cache,
		);
		// A tile reads what is painted half a tile beyond itself: the hills and that much around them.
		expect(cache.computed - computedBefore).toBeLessThanOrEqual(REACHED_AT_MOST);
		const rangeTiles = [...before.tiles].filter(([, tile]) =>
			tile.heights.some((h) => h > PEAKS_ABOVE_M),
		);
		expect(rangeTiles.length).toBeGreaterThan(0);
		for (const [id, tile] of rangeTiles) expect(after.tiles.get(id)).toBe(tile);
	});

	it('computes no tile again for relief painted beside it, where none is painted on it', () => {
		const cache = new HeightCache();
		const before = heightsOf({ mountains: disc(0, 0, RANGE_RADIUS_M) }, cache);
		const computedBefore = cache.computed;
		const painted = {
			mountains: disc(0, 0, RANGE_RADIUS_M),
			hills: disc(RANGE_RADIUS_M + TILE_M * 2, 0, TILE_M / 2),
		};
		const after = heightsOf(painted, cache);
		// Relief rises only on what is painted: every tile computed again holds some of the hills.
		const changed = [...after.tiles].filter(([id, tile]) => before.tiles.get(id) !== tile);
		expect(changed.length).toBeGreaterThan(0);
		expect(cache.computed - computedBefore).toBe(changed.length);
		for (const [, tile] of changed) expect(tile.heights.some((height) => height > 0)).toBe(true);
		expect(new Map(after.tiles)).toEqual(new Map(heightsOf(painted).tiles));
	});

	/** A tile east of the range and clear of it, with the tile east of that. */
	const EAST = { ti: 3, tj: 0 };
	const eastX = EAST.ti * TILE_M;
	const midY = (EAST.tj + 0.5) * TILE_M;

	it('computes a tile again when relief is painted at the foot of its plateau', () => {
		const cache = new HeightCache();
		// A plateau up to the tile's east edge, then a range begun against it, just across that edge.
		const table = disc(eastX + TILE_M * 0.8, midY, TILE_M * 0.2);
		const before = heightsOf({ plateau: table }, cache);
		const painted = { plateau: table, mountains: disc(eastX + TILE_M * 1.1, midY, TILE_M * 0.1) };
		const after = heightsOf(painted, cache);
		const id = `${EAST.ti},${EAST.tj}`;
		expect(after.tiles.get(id)).not.toBe(before.tiles.get(id));
		expect(new Map(after.tiles)).toEqual(new Map(heightsOf(painted).tiles));
	});

	it('leaves a tile it computes again the very tile it was, where the stroke changed nothing of it', () => {
		const flat = (shore: Paths64, cache: HeightCache) =>
			heightfield(
				{
					land: shore,
					relief: [mountains, hills, lowland, plateau].map((cls) => ({ cls, outline: [] })),
					generator: terrainGenerator,
					frame: FRAME,
					metersPerMm: METERS_PER_MM,
				},
				cache,
			);
		// The island's east shore crosses this tile. An islet rises in the tile east of it: within
		// the blocks the shore's tile reads of the land, and farther off than its water is tracked.
		const shoreTile = `${Math.floor(ISLAND_RADIUS_M / TILE_M)},0`;
		const isletAt = (Math.floor(ISLAND_RADIUS_M / TILE_M) + 1) * TILE_M + CELL_M * 20;
		const withIslet = [...land, ...disc(isletAt, TILE_M / 2, CELL_M * 2)];
		const cache = new HeightCache();
		const before = flat(land, cache);
		const readBefore = cache.readBy.get(shoreTile);
		const after = flat(withIslet, cache);
		expect(after.tiles.size).toBeGreaterThan(before.tiles.size);
		expect(cache.readBy.get(shoreTile)).not.toBe(readBefore);
		expect(after.tiles.get(shoreTile)).toBe(before.tiles.get(shoreTile));
		// A tile's fingerprint tells what it holds, however it came to hold it.
		const fresh = new HeightCache();
		expect(new Map(after.tiles)).toEqual(new Map(flat(withIslet, fresh).tiles));
		// What the tile read is remembered with it: a change far from it computes no more tiles
		// here than in a cache that never held the tile it was.
		const farther = [...withIslet, ...disc(-isletAt, TILE_M / 2, CELL_M * 2)];
		const [computedAfter, computedFresh] = [cache.computed, fresh.computed];
		flat(farther, cache);
		flat(farther, fresh);
		expect(cache.computed - computedAfter).toBe(fresh.computed - computedFresh);
	});

	it('computes a tile again when relief is painted beside its low ground', () => {
		const cache = new HeightCache();
		// Low ground up to the tile's east edge, then hills begun against it, just across that edge.
		const basin = block(
			eastX + TILE_M * 0.5,
			midY - TILE_M * 0.3,
			eastX + TILE_M,
			midY + TILE_M * 0.3,
		);
		const beside = block(
			eastX + TILE_M,
			midY - TILE_M * 0.3,
			eastX + TILE_M * 1.3,
			midY + TILE_M * 0.3,
		);
		const before = heightsOf({ lowland: basin }, cache);
		const painted = { lowland: basin, hills: beside };
		const after = heightsOf(painted, cache);
		const id = `${EAST.ti},${EAST.tj}`;
		expect(after.tiles.get(id)).not.toBe(before.tiles.get(id));
		expect(new Map(after.tiles)).toEqual(new Map(heightsOf(painted).tiles));
	});

	/** An island small enough that working it out afresh is quick. */
	const ISLET_RADIUS_M = 250_000;
	/** Strokes land on the islet, across its shore, and clear of it. */
	const PAINTED_WITHIN_M = 380_000;
	type Layer = 'land' | 'mountains' | 'hills' | 'lowland' | 'marsh' | 'plateau';
	const NOTHING = { mountains: [], hills: [], lowland: [], marsh: [], plateau: [] };
	const stroke = fc.record({
		layer: fc.constantFrom<Layer>('land', 'mountains', 'hills', 'lowland', 'marsh', 'plateau'),
		x: fc.integer({ min: -PAINTED_WITHIN_M, max: PAINTED_WITHIN_M }),
		y: fc.integer({ min: -PAINTED_WITHIN_M, max: PAINTED_WITHIN_M }),
		radius: fc.integer({ min: 12_000, max: 150_000 }),
	});

	function inputOf(painted: Record<Layer, Paths64>): HeightInput {
		return {
			land: painted.land,
			relief: [mountains, hills, lowland, marsh, plateau].map((cls) => ({
				cls,
				outline: painted[cls.id as Layer] ?? [],
			})),
			generator: terrainGenerator,
			frame: FRAME,
			metersPerMm: METERS_PER_MM,
		};
	}

	const same = (one: ArrayLike<number> | undefined, other: ArrayLike<number> | undefined) =>
		one?.length === other?.length &&
		Array.prototype.every.call(one ?? [], (value, k) => value === other?.[k]);

	/** The tiles that are not the very same in two heightfields, and whether their seas differ. */
	function differing(kept: Heights, fresh: Heights): string[] {
		const ids = new Set([...kept.tiles.keys(), ...fresh.tiles.keys()]);
		const tiles = [...ids].filter((id) => {
			const held = kept.tiles.get(id);
			const made = fresh.tiles.get(id);
			return (
				!held ||
				!made ||
				!same(held.heights, made.heights) ||
				!same(held.inland, made.inland) ||
				!same(held.low, made.low) ||
				!same(held.marsh, made.marsh) ||
				!same(held.raised, made.raised)
			);
		});
		return same(kept.sea?.depths, fresh.sea?.depths) ? tiles : [...tiles, 'sea'];
	}

	it('gives what a fresh derive gives when a shore moves by less than a cell', () => {
		// A square islet whose eastern shore stands between two columns of cells. Moved a third of
		// a cell it passes the middle of none, so the land covers the very cells it covered: only
		// the shore itself says it has moved.
		const HALF_M = 200_000;
		const islet = (eastM: number): Paths64 => [
			ringToPath(
				Float64Array.from([-HALF_M, -HALF_M, eastM, -HALF_M, eastM, HALF_M, -HALF_M, HALF_M]),
				FRAME.quantumM,
				0,
			),
		];
		const [nearer, farther] = [0.1, 0.4].map((share) => islet(HALF_M + share * CELL_M));
		const cache = new HeightCache();
		heightfield(inputOf({ land: nearer ?? [], ...NOTHING }), cache);
		const moved = inputOf({ land: farther ?? [], ...NOTHING });
		expect(differing(heightfield(moved, cache), heightfield(moved, new HeightCache()))).toEqual([]);
	});

	// Regression: a tile's key numbered only the classes that were painted, so a plateau alone and
	// a marsh alone with the same outline had the same key.
	it('computes a tile again when another class is painted with the same outline', () => {
		const outline = disc(0, 0, TILE_M / 2);
		const cache = new HeightCache();
		for (const kind of ['plateau', 'marsh', 'lowland', 'hills', 'mountains'] as const) {
			const kept = heightsOf({ [kind]: outline }, cache);
			expect(differing(kept, heightsOf({ [kind]: outline })), kind).toEqual([]);
		}
	});

	it('gives what a fresh derive gives, whatever was painted before', () => {
		fc.assert(
			fc.property(fc.array(stroke, { minLength: 2, maxLength: 4 }), (strokes) => {
				const cache = new HeightCache();
				const painted: Record<Layer, Paths64> = {
					land: disc(0, 0, ISLET_RADIUS_M),
					...NOTHING,
				};
				heightfield(inputOf(painted), cache);
				for (const { layer, x, y, radius } of strokes) {
					painted[layer] = [...painted[layer], ...disc(x, y, radius)];
					const kept = heightfield(inputOf(painted), cache);
					expect(differing(kept, heightfield(inputOf(painted), new HeightCache()))).toEqual([]);
				}
			}),
			{ numRuns: 12 },
		);
	});
});

describe('how a range meets the plain', () => {
	const heights = cells(range, RANGE_RADIUS_M * 1.1);
	/** The step between neighboring cells that all but the steepest twentieth stay under, in a ring around the range's middle. */
	function steepBetween(fromM: number, toM: number): number {
		const steps: number[] = [];
		for (const [key, height] of heights) {
			const [i = 0, j = 0] = key.split(',').map(Number);
			const distance = Math.sqrt((i + 0.5) ** 2 + (j + 0.5) ** 2) * CELL_M;
			if (distance < fromM || distance >= toM) continue;
			for (const neighbor of [`${i + 1},${j}`, `${i},${j + 1}`]) {
				const other = heights.get(neighbor);
				if (other !== undefined) steps.push(Math.abs(other - height));
			}
		}
		steps.sort((a, b) => a - b);
		return steps[Math.floor(steps.length * 0.95)] ?? 0;
	}
	function tallestBetween(fromM: number, toM: number): number {
		let tallest = 0;
		for (const [key, height] of heights) {
			const [i = 0, j = 0] = key.split(',').map(Number);
			const distance = Math.sqrt((i + 0.5) ** 2 + (j + 0.5) ** 2) * CELL_M;
			if (distance >= fromM && distance < toM) tallest = Math.max(tallest, height);
		}
		return tallest;
	}

	// The range used to end in a ring of small peaks as steep as its tallest: a slab on the plain.
	it('as foothills: its outer belt is far lower and far gentler than its middle', () => {
		const belt = [RANGE_RADIUS_M * 0.93, RANGE_RADIUS_M] as const;
		const middle = [0, RANGE_RADIUS_M * 0.5] as const;
		// The belt begins at the range's edge itself, where the ground first rises: an edge is
		// roughened before the ground is raised from it, and nothing of it wanders in after.
		expect(tallestBetween(...belt)).toBeLessThan(tallestBetween(...middle) * 0.3);
		expect(steepBetween(...belt)).toBeLessThan(steepBetween(...middle) * 0.6);
	});

	// Regression: rolling ground rose and fell again along the edge of every range, which stood in a
	// ring up to 300 m high where a world's hills were set high.
	it('with no ring of rolling ground around it', () => {
		// Peaks of 1 m leave only the rolling ground, as high as a world may set it.
		const rolling = { ...terrainGenerator, peakM: 1, hillM: 800 };
		const painted = { mountains: disc(0, 0, RANGE_RADIUS_M) };
		const ranged = cells(heightsOf(painted, new HeightCache(), rolling), RANGE_RADIUS_M);
		const plain = cells(heightsOf({}), RANGE_RADIUS_M);
		for (const [key, height] of ranged) {
			expect(height - (plain.get(key) ?? 0)).toBeLessThan(1.01);
		}
	});

	it('with every peak at full height when the pack asks for no foothills', () => {
		const abrupt = cells(
			heightsOf({ mountains: disc(0, 0, RANGE_RADIUS_M) }, new HeightCache(), {
				...terrainGenerator,
				foothillWay: 0,
			}),
			RANGE_RADIUS_M,
		);
		let taller = 0;
		for (const [key, height] of abrupt) {
			expect(height).toBeGreaterThanOrEqual((heights.get(key) ?? 0) - 1e-3);
			if (height > (heights.get(key) ?? 0) + 1) taller += 1;
		}
		expect(taller).toBeGreaterThan(0);
	});

	it('on hollow slopes: lower everywhere than straight ones, but for the summits', () => {
		const straight = cells(
			heightsOf({ mountains: disc(0, 0, RANGE_RADIUS_M) }, new HeightCache(), {
				...terrainGenerator,
				peakHollow: 0,
			}),
			RANGE_RADIUS_M,
		);
		let lower = 0;
		for (const [key, height] of heights) {
			if (!straight.has(key)) continue;
			expect(height).toBeLessThanOrEqual((straight.get(key) ?? 0) + 1e-3);
			if (height < (straight.get(key) ?? 0) - 1) lower += 1;
		}
		expect(lower).toBeGreaterThan(straight.size * 0.3);
		// A summit is as high either way: the tallest ground hardly differs.
		const tallest = (values: Map<string, number>) => Math.max(...values.values());
		expect(tallest(heights)).toBeGreaterThan(tallest(straight) * 0.9);
	});
});

describe('hills', () => {
	/** How far out from a summit the ground's fall is measured, against its fall one cell out. */
	const FAR_CELLS = 3;
	const HILLS_RADIUS_M = RANGE_RADIUS_M;
	/** Well inside what was painted, where the ground has risen all the way. */
	const INSIDE_M = HILLS_RADIUS_M * 0.8;
	/** Deep inside a range: its edge, with its ramp and its wander, is far off. */
	const DEEP_M = RANGE_RADIUS_M * 0.6;
	const pointedPeaks: TerrainGenerator = { ...terrainGenerator, peakRound: 0 };
	const hillsOf = (generator: TerrainGenerator) =>
		cells(
			heightsOf({ hills: disc(0, 0, HILLS_RADIUS_M) }, new HeightCache(), generator),
			HILLS_RADIUS_M,
		);
	const round = hillsOf(terrainGenerator);
	const pointed = hillsOf(pointedPeaks);

	/** The cells within a distance of the middle, by cell index. */
	function within(values: Map<string, number>, radiusM: number): [number, number, number][] {
		const found: [number, number, number][] = [];
		for (const [key, height] of values) {
			const [i = 0, j = 0] = key.split(',').map(Number);
			if (Math.sqrt((i + 0.5) ** 2 + (j + 0.5) ** 2) * CELL_M < radiusM) found.push([i, j, height]);
		}
		return found;
	}

	/**
	 * How the ground falls away from a summit: its fall `FAR_CELLS` out as a multiple of its
	 * fall one cell out, for the middle one of the summits. A straight slope has fallen
	 * `FAR_CELLS` times as far; a top that is level, about that squared.
	 */
	function summitFall(values: Map<string, number>): number {
		const at = (i: number, j: number) => values.get(`${i},${j}`);
		const falls: number[] = [];
		for (const [i, j, height] of within(values, INSIDE_M)) {
			const around = [-1, 0, 1].flatMap((dj) => [-1, 0, 1].map((di) => at(i + di, j + dj)));
			const summit = around.every((other, k) => k === 4 || (other !== undefined && other < height));
			if (!summit) continue;
			const fall = (cellsOut: number) =>
				height -
				[at(i + cellsOut, j), at(i - cellsOut, j), at(i, j + cellsOut), at(i, j - cellsOut)].reduce(
					(sum: number, other) => sum + (other ?? height),
					0,
				) /
					4;
			if (fall(1) > 0) falls.push(fall(FAR_CELLS) / fall(1));
		}
		expect(falls.length).toBeGreaterThan(10);
		falls.sort((a, b) => a - b);
		return falls[Math.floor(falls.length / 2)] ?? 0;
	}

	// Hills were mountains at a quarter of the height: as pointed, with faces cut into them.
	it('are domes: about level at their summits, where pointed peaks fall away at once', () => {
		expect(summitFall(pointed)).toBeLessThan(FAR_CELLS * 1.5);
		expect(summitFall(round)).toBeGreaterThan(FAR_CELLS * 2);
	});

	it('stand about as tall as pointed ones would, and fuller', () => {
		const tallest = (values: Map<string, number>) =>
			Math.max(...within(values, INSIDE_M).map(([, , height]) => height));
		const mean = (values: Map<string, number>) => {
			const heights = within(values, INSIDE_M).map(([, , height]) => height);
			return heights.reduce((sum, height) => sum + height, 0) / heights.length;
		};
		expect(tallest(round)).toBeGreaterThan(tallest(pointed) * 0.95);
		expect(tallest(round)).toBeLessThan(tallest(pointed) * 1.05);
		expect(mean(round)).toBeGreaterThan(mean(pointed) * 1.05);
	});

	it('leave a range as pointed as ever deep inside it, to the last bit', () => {
		const sharp = cells(
			heightsOf({ mountains: disc(0, 0, RANGE_RADIUS_M) }, new HeightCache(), pointedPeaks),
			RANGE_RADIUS_M,
		);
		const deep = within(cells(range, RANGE_RADIUS_M), DEEP_M);
		expect(deep.length).toBeGreaterThan(0);
		for (const [i, j, height] of deep) expect(height).toBe(sharp.get(`${i},${j}`));
	});

	it('round a range’s foothills too, where its land has not risen far', () => {
		const sharp = cells(
			heightsOf({ mountains: disc(0, 0, RANGE_RADIUS_M) }, new HeightCache(), pointedPeaks),
			RANGE_RADIUS_M,
		);
		const rounded = cells(range, RANGE_RADIUS_M);
		const belt = within(rounded, RANGE_RADIUS_M).filter(
			([i, j]) => Math.sqrt((i + 0.5) ** 2 + (j + 0.5) ** 2) * CELL_M > RANGE_RADIUS_M * 0.85,
		);
		const fuller = belt.filter(([i, j, height]) => height > (sharp.get(`${i},${j}`) ?? 0) + 1);
		expect(fuller.length).toBeGreaterThan(belt.length * 0.1);
		// A dome eases into the ground at its foot, so it lies a little lower there; on the
		// whole the belt stands higher.
		const total = (heightOf: (cell: [number, number, number]) => number) =>
			belt.reduce((sum, cell) => sum + heightOf(cell), 0);
		expect(total(([, , height]) => height)).toBeGreaterThan(
			total(([i, j]) => sharp.get(`${i},${j}`) ?? 0),
		);
	});
});

describe('low ground', () => {
	const LOW_RADIUS_M = 150_000;
	const DROP_M = lowland.basinM ?? 0;
	const plains = heightsOf({});
	const flat = terrainOf(plains).terrain;

	describe('inland', () => {
		const basin = heightsOf({ lowland: disc(0, 0, LOW_RADIUS_M) });
		const sunk = terrainOf(basin).terrain;

		it('lies lower than the plain by its drop, well inside what was painted', () => {
			for (const [x, y] of [
				[0, 0],
				[LOW_RADIUS_M * 0.4, 0],
				[0, -LOW_RADIUS_M * 0.4],
			] as const) {
				expect(sunk.heightAt(x, y)).toBeCloseTo(flat.heightAt(x, y) - DROP_M, 0);
				expect(sunk.flatAt(x, y)).toBeCloseTo(1);
			}
		});

		it('changes nothing outside what was painted', () => {
			for (let turn = 0; turn < 12; turn++) {
				const angle = (turn / 12) * Math.PI * 2;
				const x = Math.cos(angle) * (LOW_RADIUS_M + CELL_M * 3);
				const y = Math.sin(angle) * (LOW_RADIUS_M + CELL_M * 3);
				expect(sunk.heightAt(x, y)).toBeCloseTo(flat.heightAt(x, y), 3);
				expect(sunk.flatAt(x, y)).toBe(0);
			}
		});

		it('eases down from its edge: no step anywhere', () => {
			const reach = Math.ceil((LOW_RADIUS_M * 1.1) / CELL_M);
			for (let i = -reach; i < reach; i++) {
				const here = sunk.heightAt((i + 0.5) * CELL_M, CELL_M / 2);
				const next = sunk.heightAt((i + 1.5) * CELL_M, CELL_M / 2);
				expect(Math.abs(next - here)).toBeLessThan(DROP_M * 0.5);
			}
		});

		// Regression: its edge was as steep as the foot of a range, and steeper still the narrower
		// it was painted.
		it.each([1.5, 3, 6, 20])('slopes down gently where it is %f mm wide', (widthMm) => {
			const halfM = (widthMm * METERS_PER_MM) / 2;
			const strip = heightsOf({ lowland: block(-halfM, -LOW_RADIUS_M, halfM, LOW_RADIUS_M) });
			const ground = terrainOf(strip).terrain;
			const downAt = (i: number) => {
				const x = (i + 0.5) * CELL_M;
				return flat.heightAt(x, CELL_M / 2) - ground.heightAt(x, CELL_M / 2);
			};
			// An eased slope is half as steep again at its middle as it is on the whole.
			const steepestM = ((DROP_M * 1.5) / terrainGenerator.easeMm) * terrainGenerator.cellMm;
			const reach = Math.ceil(halfM / CELL_M) + 2;
			let deepest = 0;
			for (let i = -reach; i < reach; i++) {
				expect(Math.abs(downAt(i + 1) - downAt(i))).toBeLessThan(steepestM * 1.1);
				deepest = Math.max(deepest, downAt(i));
			}
			expect(deepest).toBeGreaterThan(DROP_M * 0.1);
		});

		it('does not reshape a range when it is first painted far away', () => {
			const withBasin = heightsOf({
				mountains: disc(0, 0, RANGE_RADIUS_M),
				lowland: disc(-600_000, 0, 60_000),
			});
			const before = cells(range, RANGE_RADIUS_M);
			const after = cells(withBasin, RANGE_RADIUS_M);
			for (const [key, height] of before) expect(after.get(key)).toBe(height);
		});
	});

	// Regression: each class used to rise to the plain at its own edge, which left a ridge of
	// ordinary land between a marsh and the lowland around it.
	describe('of two classes', () => {
		const INNER_RADIUS_M = 80_000;
		const inner = disc(0, 0, INNER_RADIUS_M);
		const outer = ringOf(LOW_RADIUS_M, INNER_RADIUS_M);
		/** Inside the ramp at the outer edge. */
		const WITHIN_M = LOW_RADIUS_M - 2 * terrainGenerator.edgeRampMm * METERS_PER_MM;
		const [shallower, deeper] = [lowland.basinM ?? 0, marsh.basinM ?? 0];

		it.each([
			['a marsh in a lowland', { lowland: outer, marsh: inner }],
			['a lowland in a marsh', { marsh: outer, lowland: inner }],
			[
				'a marsh beside a lowland',
				{
					lowland: disc(0, 0, LOW_RADIUS_M).map((path) => path.filter(({ x }) => x <= 0)),
					marsh: disc(0, 0, LOW_RADIUS_M).map((path) => path.filter(({ x }) => x >= 0)),
				},
			],
		] as const)('has no ridge between them: %s', (_, painted) => {
			const joined = terrainOf(heightsOf(painted)).terrain;
			for (let x = -WITHIN_M; x <= WITHIN_M; x += CELL_M) {
				for (const y of [CELL_M / 2, INNER_RADIUS_M / 3]) {
					if (Math.hypot(x, y) > WITHIN_M) continue;
					const downM = flat.heightAt(x, y) - joined.heightAt(x, y);
					expect(downM, `${x}, ${y}`).toBeGreaterThan(shallower - 1);
					expect(downM, `${x}, ${y}`).toBeLessThan(deeper + 1);
					expect(joined.flatAt(x, y), `${x}, ${y}`).toBeCloseTo(1);
				}
			}
		});

		it('holds water only in the marsh', () => {
			const { tiles } = heightsOf({ lowland: outer, marsh: inner });
			let wettest = 0;
			for (const { ti, tj, marsh: held } of tiles.values()) {
				held?.forEach((share, k) => {
					const x = (ti * SURFACE_TILE_CELLS + (k % SURFACE_TILE_CELLS) + 0.5) * CELL_M;
					const y = (tj * SURFACE_TILE_CELLS + Math.floor(k / SURFACE_TILE_CELLS) + 0.5) * CELL_M;
					wettest = Math.max(wettest, share);
					if (Math.hypot(x, y) > INNER_RADIUS_M + CELL_M) expect(share).toBe(0);
				});
			}
			expect(wettest).toBe(1);
		});

		it('does not change a marsh when a lowland is painted far away', () => {
			const alone = heightsOf({ marsh: inner });
			const both = heightsOf({ marsh: inner, lowland: disc(-600_000, 0, 60_000) });
			expect(both.tiles.get('0,0')).toEqual(alone.tiles.get('0,0'));
		});
	});

	// Regression: low ground climbed back to the plain at its own edge, which left a shelf of
	// ordinary land along the foot of whatever rose beside it.
	describe('beside ground that rises', () => {
		const west = block(-LOW_RADIUS_M, -LOW_RADIUS_M, 0, LOW_RADIUS_M);
		const east = block(0, -LOW_RADIUS_M, LOW_RADIUS_M, LOW_RADIUS_M);
		/** Peaks of 1 m and no rolling ground leave the lie of the land alone. */
		const level = { ...terrainGenerator, peakM: 1, hillM: 0 };
		const alongEdge = [-0.5, -0.2, 0, 0.3, 0.6].map((share) => share * LOW_RADIUS_M);

		it.each(['hills', 'mountains', 'plateau'] as const)('runs on to the foot of %s', (kind) => {
			const painted = { lowland: west, [kind]: east };
			const beside = terrainOf(heightsOf(painted, new HeightCache(), level)).terrain;
			for (const y of alongEdge) {
				const downM = flat.heightAt(-CELL_M, y) - beside.heightAt(-CELL_M, y);
				expect(downM, `${y}`).toBeGreaterThan(DROP_M - 2);
			}
		});

		it('leaves the top of a plateau above it level, right up to its rim', () => {
			const RAISE_M = plateau.tableM ?? 0;
			let onTop = 0;
			for (const [id, tile] of heightsOf({ lowland: west, plateau: east }).tiles) {
				const plain = plains.tiles.get(id);
				tile.raised?.forEach((liftedM, k) => {
					if (liftedM < RAISE_M) return;
					onTop += 1;
					expect((tile.heights[k] ?? 0) - (plain?.heights[k] ?? 0)).toBeCloseTo(RAISE_M, 1);
				});
			}
			expect(onTop).toBeGreaterThan(0);
		});

		it('holds no water on the slopes beside a marsh', () => {
			for (const { ti, marsh: held } of heightsOf({ marsh: west, hills: east }).tiles.values()) {
				held?.forEach((share, k) => {
					const x = (ti * SURFACE_TILE_CELLS + (k % SURFACE_TILE_CELLS) + 0.5) * CELL_M;
					if (x > 0) expect(share).toBe(0);
				});
			}
		});
	});

	// Low ground used to treat the shore as one of its own edges: it faded out along the
	// water, and the shore's bank stood between the two as a pale rim.
	describe('against the water', () => {
		const SHORE_X = ISLAND_RADIUS_M;
		const coastal = heightsOf({ lowland: disc(SHORE_X, 0, LOW_RADIUS_M) });
		const wet = terrainOf(coastal).terrain;
		/** Points along the x axis, this far inland of the shore. */
		const inlandOf = (source: typeof wet, distanceM: number) => ({
			height: source.heightAt(SHORE_X - distanceM, 0),
			low: source.flatAt(SHORE_X - distanceM, 0),
		});

		it('runs level into it: the shore has no bank there', () => {
			const bankReachM = terrainGenerator.bankMm * METERS_PER_MM;
			expect(inlandOf(flat, bankReachM).height).toBeGreaterThan(terrainGenerator.bankM * 0.9);
			expect(inlandOf(wet, bankReachM).height).toBeLessThan(terrainGenerator.bankM * 0.2);
		});

		it('is low ground right up to the shore, and still land', () => {
			for (const cellsInland of [0.75, 2, 6]) {
				const { height, low } = inlandOf(wet, cellsInland * CELL_M);
				expect(low).toBeGreaterThan(0.95);
				expect(height).toBeGreaterThan(0);
			}
		});

		it('still rises inland, so water runs off it to the shore', () => {
			expect(inlandOf(wet, LOW_RADIUS_M * 0.5).height).toBeGreaterThan(
				inlandOf(wet, CELL_M * 2).height,
			);
		});
	});
});

describe('a plateau', () => {
	const PLATEAU_RADIUS_M = 150_000;
	const RAISE_M = plateau.tableM ?? 0;
	const plains = heightsOf({});
	const flat = terrainOf(plains).terrain;
	const table = heightsOf({ plateau: disc(0, 0, PLATEAU_RADIUS_M) });
	const raised = terrainOf(table).terrain;
	const climbM = (terrainGenerator.scarpMm + terrainGenerator.gullyMm) * METERS_PER_MM + CELL_M * 2;
	const TURNS = 24;
	const around = (radiusM: number) =>
		Array.from({ length: TURNS }, (_, turn) => {
			const angle = (turn / TURNS) * Math.PI * 2;
			return [Math.cos(angle) * radiusM, Math.sin(angle) * radiusM] as const;
		});

	it('lifts the ground whole, as level on top as the plain it was, from the head of its scarp in', () => {
		for (const radiusM of [0, PLATEAU_RADIUS_M / 2, PLATEAU_RADIUS_M - climbM]) {
			for (const [x, y] of around(radiusM)) {
				expect(raised.heightAt(x, y) - flat.heightAt(x, y)).toBeCloseTo(RAISE_M, 0);
			}
		}
	});

	it('changes nothing outside what was painted', () => {
		for (const [x, y] of around(PLATEAU_RADIUS_M + CELL_M * 3)) {
			expect(raised.heightAt(x, y)).toBeCloseTo(flat.heightAt(x, y), 3);
		}
	});

	it('is steep at its side, and never falls on the way up', () => {
		const heights = Array.from({ length: Math.ceil(climbM / CELL_M) + 3 }, (_, k) => {
			const x = PLATEAU_RADIUS_M + CELL_M - k * CELL_M;
			return raised.heightAt(x, 0) - flat.heightAt(x, 0);
		});
		for (let k = 1; k < heights.length; k++) {
			expect(heights[k] ?? 0).toBeGreaterThanOrEqual((heights[k - 1] ?? 0) - 1);
		}
		const steepest = Math.max(...heights.slice(1).map((height, k) => height - (heights[k] ?? 0)));
		expect(steepest).toBeGreaterThan(RAISE_M / 5);
	});

	it('is reached by a thin stroke too', () => {
		const thin = terrainOf(heightsOf({ plateau: disc(0, 0, CELL_M * 6) })).terrain;
		expect(thin.heightAt(0, 0) - flat.heightAt(0, 0)).toBeGreaterThan(RAISE_M * 0.8);
	});

	const HILLS_RADIUS_M = 90_000;
	const hillsOn = disc(0, 0, HILLS_RADIUS_M);
	const whole = disc(0, 0, PLATEAU_RADIUS_M);
	const plateauWithHills = {
		plateau: ringOf(PLATEAU_RADIUS_M, HILLS_RADIUS_M),
		under: whole,
		hills: hillsOn,
	};

	// Regression: a plateau used to reach only 4 mm under hills, so wide hills had a crater in the
	// middle.
	it('holds up wide hills over their whole area', () => {
		const carried = terrainOf(heightsOf(plateauWithHills)).terrain;
		for (let radiusM = 0; radiusM < PLATEAU_RADIUS_M - climbM; radiusM += CELL_M * 2) {
			for (const [x, y] of around(radiusM)) {
				const lift = carried.heightAt(x, y) - flat.heightAt(x, y);
				expect(lift, `${radiusM} m out`).toBeGreaterThan(RAISE_M - 1);
			}
		}
	});

	describe('with hills around it', () => {
		const FIELD_RADIUS_M = PLATEAU_RADIUS_M * 1.6;
		const hillsAround = ringOf(FIELD_RADIUS_M, PLATEAU_RADIUS_M);
		const mesa = heightsOf({ plateau: whole, hills: hillsAround });

		// Regression: the plateau used to reach under these hills too, and looked like a dome with no
		// cliff.
		it('lifts nothing outside its own area', () => {
			let most = 0;
			for (const { ti, tj, raised: lifted } of mesa.tiles.values()) {
				lifted?.forEach((liftedM, k) => {
					const x = (ti * SURFACE_TILE_CELLS + (k % SURFACE_TILE_CELLS) + 0.5) * CELL_M;
					const y = (tj * SURFACE_TILE_CELLS + Math.floor(k / SURFACE_TILE_CELLS) + 0.5) * CELL_M;
					most = Math.max(most, liftedM);
					if (Math.hypot(x, y) > PLATEAU_RADIUS_M + CELL_M) expect(liftedM).toBe(0);
				});
			}
			expect(most).toBeCloseTo(RAISE_M, 0);
		});

		it('has hills right up to its cliff and none on top', () => {
			// Peaks of 1 m leave only the rolling ground of the hills, which does not depend on their size.
			const rolling = { ...terrainGenerator, peakM: 1 };
			const beside = terrainOf(
				heightsOf({ plateau: whole, hills: hillsAround }, new HeightCache(), rolling),
			).terrain;
			const open = terrainOf(
				heightsOf({ hills: disc(0, 0, FIELD_RADIUS_M) }, new HeightCache(), rolling),
			).terrain;
			for (const [x, y] of around(PLATEAU_RADIUS_M + CELL_M * 2)) {
				expect(Math.abs(beside.heightAt(x, y) - open.heightAt(x, y))).toBeLessThan(2);
			}
			for (const [x, y] of around(PLATEAU_RADIUS_M - climbM)) {
				expect(beside.heightAt(x, y) - flat.heightAt(x, y)).toBeCloseTo(RAISE_M, 0);
			}
		});
	});

	it('keeps a peak that was moved onto its top', () => {
		const range = { plateau: whole, hills: disc(PLATEAU_RADIUS_M * 1.6, 0, 80_000) };
		const [tallest] = [...heightsOf(range).tiles.values()]
			.flatMap(({ summits = [] }) => summits)
			.sort((a, b) => b.share - a.share);
		if (!tallest) throw new Error('hills have summits');
		const moved = heightfield(
			{
				land,
				relief: [
					{ cls: hills, outline: range.hills },
					{ cls: plateau, outline: range.plateau },
				],
				generator: terrainGenerator,
				frame: FRAME,
				metersPerMm: METERS_PER_MM,
				peaks: { [tallest.id]: { offsetM: { x: -tallest.x, y: -tallest.y } } },
			},
			new HeightCache(),
		);
		const top = Math.max(...cells(moved, CELL_M * 10).values());
		expect(top - flat.heightAt(0, 0)).toBeGreaterThan(RAISE_M * 1.05);
	});

	it('never lifts a range past the tallest a map may hold', () => {
		const both = heightsOf({
			plateau: disc(0, 0, RANGE_RADIUS_M * 1.4),
			mountains: disc(0, 0, RANGE_RADIUS_M),
		});
		for (const tile of both.tiles.values()) {
			expect(Math.max(...tile.heights)).toBeLessThanOrEqual(maxHeightM(terrainGenerator));
		}
	});

	it('is kept as a fresh one is made, stroke after stroke beside other relief', () => {
		const cache = new HeightCache();
		const steps: Painted[] = [
			{ plateau: disc(0, 0, PLATEAU_RADIUS_M) },
			{ plateau: disc(0, 0, PLATEAU_RADIUS_M), hills: disc(PLATEAU_RADIUS_M * 1.2, 0, 60_000) },
			{
				plateau: disc(30_000, 0, PLATEAU_RADIUS_M),
				hills: disc(PLATEAU_RADIUS_M * 1.2, 0, 60_000),
			},
			{ hills: disc(PLATEAU_RADIUS_M * 1.2, 0, 60_000) },
			plateauWithHills,
			{ ...plateauWithHills, marsh: disc(-PLATEAU_RADIUS_M * 1.3, 0, 60_000) },
			{ plateau: plateauWithHills.plateau, hills: hillsOn },
			{ plateau: plateauWithHills.plateau, under: whole, marsh: hillsOn },
		];
		for (const painted of steps) {
			const kept = heightsOf(painted, cache);
			const fresh = heightsOf(painted);
			expect([...kept.tiles.keys()].sort()).toEqual([...fresh.tiles.keys()].sort());
			for (const [id, tile] of fresh.tiles) {
				expect(kept.tiles.get(id)?.heights, id).toEqual(tile.heights);
				expect(kept.tiles.get(id)?.raised, id).toEqual(tile.raised);
			}
		}
	});
});

describe('terrain in the tilted view', () => {
	it('draws flat ground where it lies, and lifts high ground up the page', () => {
		const flatLiftM = terrain.heightAt(-ISLAND_RADIUS_M * 0.6, 0) * LIFT_PER_M;
		const lowlandM =
			terrainGenerator.bankM + terrainGenerator.landRiseM + terrainGenerator.lowlandNoiseM;
		expect(flatLiftM).toBeLessThan(lowlandM * LIFT_PER_M);
		const tallest = Math.max(...cells(range, RANGE_RADIUS_M).values()) * LIFT_PER_M;
		expect(tallest).toBeGreaterThan(flatLiftM * 5);
	});

	it('hides ground behind nearer peaks, and shows the plain in front of the range', () => {
		/** Whether the page point a spot is drawn at shows nearer ground instead. */
		const hidden = (x: number, y: number) =>
			seenGroundY(terrain, x, y - terrain.heightAt(x, y) * LIFT_PER_M, LIFT_PER_M) > y + CELL_M;
		expect(hidden(0, RANGE_RADIUS_M * 1.05)).toBe(false);
		let count = 0;
		for (let j = -100; j < 100; j += 4) {
			for (let i = -100; i < 100; i += 4) {
				if (hidden((i + 0.5) * CELL_M, (j + 0.5) * CELL_M)) count++;
			}
		}
		expect(count).toBeGreaterThan(0);
	});

	it('carries one surface tile per tile of heights, north to south', () => {
		expect(surface.length).toBe(range.tiles.size);
		for (let k = 1; k < surface.length; k++) {
			expect(surface[k]?.tj ?? 0).toBeGreaterThanOrEqual(surface[k - 1]?.tj ?? 0);
		}
	});
});

describe('a surface item kept from one derive to the next', () => {
	const noCover = { trees: new Map(), fields: new Map(), sand: new Map() };
	const sources = { ground: [], cover: [], political: [] };
	const reach = { groundM: 0, politicalM: 0 };
	const itemsOf = (heights: Heights, cache: SurfaceCache) =>
		new Map(
			surfaceItems(heights, noCover, new Map(), sources, reach, cache).map((item) => [
				item.id,
				item,
			]),
		);
	const sameSamples = (one: Float32Array, other: Float32Array) =>
		one.length === other.length && one.every((value, k) => Object.is(value, other[k]));

	it('has a new key only where what it shows changed, and is otherwise the very item it was', () => {
		const cache = new SurfaceCache();
		const before = itemsOf(range, cache);
		// Hills well inside one tile: the tiles around it are built from it too, and show none of it.
		const hillsAt = { x: RANGE_RADIUS_M + TILE_M * 2.5, y: TILE_M * 0.5 };
		const hilly = heightsOf({
			mountains: disc(0, 0, RANGE_RADIUS_M),
			hills: disc(hillsAt.x, hillsAt.y, TILE_M / 8),
		});
		const after = itemsOf(hilly, cache);
		const beside = [...after.values()].filter(
			({ ti, tj }) =>
				Math.abs(ti - Math.floor(hillsAt.x / TILE_M)) <= 1 &&
				Math.abs(tj - Math.floor(hillsAt.y / TILE_M)) <= 1,
		);
		expect(beside).toHaveLength(9);
		let redrawn = 0;
		for (const item of after.values()) {
			const was = before.get(item.id);
			if (!was) throw new Error('the same tiles hold the ground');
			const shows = sameSamples(item.heights, was.heights) && sameSamples(item.inland, was.inland);
			expect(item.key === was.key).toBe(shows);
			if (shows) expect(item).toBe(was);
			else redrawn += 1;
		}
		// The hills' own tile, and no more of those around it than their slopes reach.
		expect(redrawn).toBeGreaterThan(0);
		expect(redrawn).toBeLessThan(beside.length);
		// The keys are those a fresh build gives.
		const fresh = itemsOf(hilly, new SurfaceCache());
		for (const [id, item] of after) expect(item.key).toBe(fresh.get(id)?.key);
	});

	it('takes the strokes it now comes from, and is still the picture it was', () => {
		const cache = new SurfaceCache();
		const first = surfaceItems(range, noCover, new Map(), sources, reach, cache);
		const everywhere = { minX: -1e9, minY: -1e9, maxX: 1e9, maxY: 1e9 };
		const other = { ...sources, ground: [{ id: 'op', bounds: everywhere }] };
		const second = surfaceItems(range, noCover, new Map(), other, reach, cache);
		expect(second).not.toBe(first);
		for (const [k, item] of second.entries()) {
			expect(item.key).toBe(first[k]?.key);
			expect(item.heights).toBe(first[k]?.heights);
			expect(item.provenance).toEqual(['op']);
		}
	});
});

describe('the sea floor', () => {
	const island = heightsOf({});
	const floor = island.sea;
	if (!floor) throw new Error('a world with land has a sea floor');
	const sea = terrainOf(island).terrain;
	const reachM = terrainGenerator.seaReachMm * METERS_PER_MM;

	it('has no depth on land, deepens away from it, and is deepest beyond its reach', () => {
		expect(sea.depthAt(0, 0)).toBe(0);
		const near = sea.depthAt(ISLAND_RADIUS_M + reachM * 0.1, 0);
		const midway = sea.depthAt(ISLAND_RADIUS_M + reachM * 0.5, 0);
		expect(near).toBeGreaterThan(0);
		expect(near).toBeLessThan(midway);
		expect(midway).toBeLessThan(terrainGenerator.seaDepthM);
		expect(sea.depthAt(ISLAND_RADIUS_M + reachM * 1.1, 0)).toBe(terrainGenerator.seaDepthM);
		expect(sea.depthAt(ISLAND_RADIUS_M * 10, 0)).toBe(terrainGenerator.seaDepthM);
	});

	it('is deepest all along its own edge, so the open sea beyond it shows no seam', () => {
		const { width, height, depths } = floor;
		for (let i = 0; i < width; i++) {
			expect(depths[i]).toBe(terrainGenerator.seaDepthM);
			expect(depths[(height - 1) * width + i]).toBe(terrainGenerator.seaDepthM);
		}
		for (let j = 0; j < height; j++) {
			expect(depths[j * width]).toBe(terrainGenerator.seaDepthM);
			expect(depths[j * width + width - 1]).toBe(terrainGenerator.seaDepthM);
		}
	});

	it('varies on the way out: not the same depth all round at one distance', () => {
		const ring = Array.from({ length: 48 }, (_, turn) => {
			const angle = (turn / 48) * Math.PI * 2;
			const radius = ISLAND_RADIUS_M + reachM * 0.5;
			return sea.depthAt(Math.cos(angle) * radius, Math.sin(angle) * radius);
		});
		expect(Math.max(...ring) - Math.min(...ring)).toBeGreaterThan(
			terrainGenerator.seaDepthM * terrainGenerator.seaVariation * 0.25,
		);
	});

	it('stands while the coastline does: painting relief leaves the very same sea', () => {
		const cache = new HeightCache();
		const before = heightsOf({}, cache).sea;
		const after = heightsOf({ mountains: disc(0, 0, RANGE_RADIUS_M) }, cache).sea;
		expect(after).toBe(before);
	});
});

describe('the shore', () => {
	const island = heightsOf({});
	const shore = terrainOf(island).terrain;
	const offshoreCells = terrainGenerator.offshoreMm / terrainGenerator.cellMm;

	it('measures the distance to the coastline exactly near it, on both sides', () => {
		for (let turn = 0; turn < 24; turn++) {
			const angle = (turn / 24) * Math.PI * 2;
			for (const cells of [-1.5, -0.6, -0.2, 0.2, 0.6, 1.5]) {
				const radius = ISLAND_RADIUS_M + cells * CELL_M;
				const inland = shore.inlandAt(Math.cos(angle) * radius, Math.sin(angle) * radius);
				// The fixture's circle is a polygon, and samples are read between cell centers.
				expect(inland).toBeCloseTo(-cells, 1);
			}
		}
	});

	it('tracks water out to the offshore distance, and keeps no tile beyond it', () => {
		const out = (cells: number) => shore.inlandAt(ISLAND_RADIUS_M + cells * CELL_M, 0);
		expect(out(offshoreCells / 2)).toBeCloseTo(-offshoreCells / 2, 0);
		expect(out(offshoreCells * 0.9)).toBeLessThan(out(offshoreCells / 2));
		expect(out(offshoreCells + 1)).toBeLessThanOrEqual(-offshoreCells);
		const tileM = CELL_M * 64;
		for (const tile of island.tiles.values()) {
			const farthest = Math.max(
				Math.abs(tile.ti),
				Math.abs(tile.ti + 1),
				Math.abs(tile.tj),
				Math.abs(tile.tj + 1),
			);
			expect(farthest * tileM).toBeLessThan(ISLAND_RADIUS_M + offshoreCells * CELL_M + tileM * 2);
		}
		expect([...island.tiles.values()].some((tile) => tile.heights.every((h) => h === 0))).toBe(
			true,
		);
	});

	it('keeps water level and land above it', () => {
		for (const tile of island.tiles.values()) {
			tile.heights.forEach((height, cell) => {
				if ((tile.inland[cell] ?? 0) < 0) expect(height).toBe(0);
			});
		}
	});
});
