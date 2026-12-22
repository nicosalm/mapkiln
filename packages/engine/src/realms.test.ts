import {
	REALMS,
	SURFACE_MARGIN,
	SURFACE_SAMPLES,
	SURFACE_TILE_CELLS,
	type TileRealms,
} from '@map/scene';
import { ClipType, type Paths64 } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { AreaOp } from './areas';
import { ringToPath } from './geometry';
import { RealmCache, type RealmTiles, type RealmView, realmTiles } from './realms';
import { regionAt } from './rings';
import { apply } from './surface';
import { type Heights, tileKey } from './terrain/heightfield';
import type { Watercourse } from './terrain/watercourses';
import { type Polity, type Territories, TerritoryCache, territories } from './territories';
import { FRAME, METERS_PER_MM } from './test-fixtures';

const T = SURFACE_TILE_CELLS;
const S = SURFACE_SAMPLES;
const CELL_M = 2_000;
const TILE_M = CELL_M * T;
const BAND_CELLS = 17;
const LINE_CELLS = 1.1;
const VIEW: RealmView = {
	colors: 8,
	bandM: BAND_CELLS * CELL_M,
	lineM: LINE_CELLS * CELL_M,
	quantumM: FRAME.quantumM,
};
/** How far held ground and ground no one holds are measured, in cells. */
const HELD_CELLS = BAND_CELLS + REALMS.farCells;
const UNHELD_CELLS = REALMS.farCells;
/** Within the reach of ground no one holds every edge is measured: the answer is exact, as a float holds it. */
const EXACT = 1e-3;
/** Farther in, a sample is measured from the edge a neighbor found: the nearest, or one as far to within this. */
const RECKONED = 0.06;
const ISLAND_M = 600_000;
const UNITS_PER_M = 1 / FRAME.quantumM;
const SNAP_M = 40_000;
const TERRITORY_VIEW = {
	frame: FRAME,
	metersPerMm: METERS_PER_MM,
	snapM: SNAP_M,
	easeM: SNAP_M,
};

/** An island whose shore is cut as finely as a derived coast: an edge to every cell or so. */
function island(): Paths64 {
	const points = 1_900;
	const ring = new Float64Array(points * 2);
	for (let i = 0; i < points; i++) {
		const turn = (i / points) * Math.PI * 2;
		const radius = ISLAND_M * (1 + 0.04 * Math.sin(turn * 9) + 0.01 * Math.sin(turn * 61));
		ring[i * 2] = Math.cos(turn) * radius;
		ring[i * 2 + 1] = Math.sin(turn) * radius;
	}
	return apply(ClipType.Union, [ringToPath(ring, FRAME.quantumM, 0)], []);
}

const LAND = island();
let nextId = 0;

function paint(
	value: string | null,
	left: number,
	top: number,
	right: number,
	bottom: number,
): AreaOp {
	nextId += 1;
	return {
		id: `pol_${nextId}`,
		value,
		shape: [Float64Array.from([left, top, right, top, right, bottom, left, bottom])],
		corridorM: 0,
		roughness: 0,
	};
}

/** A river running south along x = `at(y)`, a point to every cell. */
function river(at: (y: number) => number, fromY: number, toY: number): Watercourse {
	const count = Math.round((toY - fromY) / CELL_M) + 1;
	const course = new Float64Array(count * 2);
	const level = new Float64Array(count);
	for (let i = 0; i < count; i++) {
		const y = fromY + i * CELL_M;
		course[i * 2] = at(y);
		course[i * 2 + 1] = y;
	}
	return {
		course,
		halves: new Float64Array(count).fill(1_500),
		levels: level,
		beds: level,
		drops: level,
	};
}

const FAR = ISLAND_M * 2;
/** The west and the east meet along a river that swings a little; the north lies across both, overland. */
const WANDER = river((y) => 12_000 * Math.sin(y / 90_000), -FAR, FAR);
const WEST = paint('e_west', -FAR, -FAR, 10_000, FAR);
const EAST = paint('e_east', 10_000, -FAR, FAR, FAR);
const NORTH = paint('e_north', -FAR, -FAR, FAR, -300_000);
const POLITIES: Polity[] = [
	{ id: 'e_east', classId: 'realm', color: 3 },
	{ id: 'e_north', classId: 'realm', color: 5 },
	{ id: 'e_west', classId: 'realm', color: 1 },
];

function held(ops: readonly AreaOp[], polities = POLITIES, courses = [WANDER]): Territories {
	return territories(
		ops,
		polities.map(({ id }) => id),
		LAND,
		courses,
		TERRITORY_VIEW,
		new TerritoryCache(),
	);
}

function ground(tiles: readonly (readonly [number, number])[]): Heights {
	return {
		cellM: CELL_M,
		offshoreCells: 5,
		tiles: new Map(
			tiles.map(([ti, tj]) => [
				tileKey(ti, tj),
				{ ti, tj, fingerprint: '', heights: new Float32Array(0), inland: new Float32Array(0) },
			]),
		),
	};
}

/** The tile that holds a point given in meters. */
function tileAt(x: number, y: number): [number, number] {
	return [Math.floor(x / TILE_M), Math.floor(y / TILE_M)];
}

function sampleAt(ti: number, tj: number, a: number, b: number): { x: number; y: number } {
	return {
		x: (ti * T - SURFACE_MARGIN + a + 0.5) * CELL_M,
		y: (tj * T - SURFACE_MARGIN + b + 0.5) * CELL_M,
	};
}

function distanceTo(made: Territories, e: number, x: number, y: number): number {
	const ax = made.edges[e * 4] ?? 0;
	const ay = made.edges[e * 4 + 1] ?? 0;
	const dx = (made.edges[e * 4 + 2] ?? 0) - ax;
	const dy = (made.edges[e * 4 + 3] ?? 0) - ay;
	const lengthSquared = dx * dx + dy * dy;
	const along =
		lengthSquared > 0
			? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / lengthSquared))
			: 0;
	return Math.sqrt((x - ax - dx * along) ** 2 + (y - ay - dy * along) ** 2);
}

/** What a measure of every edge says of a sample: who holds it, and the nearest edge that counts for it. */
function measured(made: Territories, x: number, y: number) {
	const ids = [...made.outlines.keys()];
	const holder = ids.findIndex(
		(id) => regionAt(made.outlines.get(id) ?? [], x * UNITS_PER_M, y * UNITS_PER_M) !== undefined,
	);
	/** How near the nearest edge that runs overland lies, and the nearest that does not, in cells. */
	const nearest = { overland: Number.POSITIVE_INFINITY, other: Number.POSITIVE_INFINITY };
	for (let e = 0; e < made.overland.length; e++) {
		if (holder >= 0 && made.holder[e] !== holder) continue;
		const kind = made.overland[e] === 1 ? 'overland' : 'other';
		nearest[kind] = Math.min(nearest[kind], distanceTo(made, e, x, y) / CELL_M);
	}
	const cells = Math.min(nearest.overland, nearest.other);
	return {
		id: holder >= 0 ? ids[holder] : undefined,
		cells,
		// Two edges that meet at a corner lie equally near every sample that corner is nearest
		// to: where one runs overland and the other along a shore, either may be the nearest.
		overland: [nearest.overland <= cells + EXACT, nearest.other <= cells + EXACT] as const,
	};
}

/** Holds every sample of a tile's realms to a measure of every edge; says how many samples it checked. */
function expectMeasured(
	made: Territories,
	polities: readonly Polity[],
	ti: number,
	tj: number,
	realms: TileRealms,
): number {
	// A tile numbers the realms that hold a sample of it, in the order of their ids.
	const present = [...holdersOf(made, ti, tj)].sort();
	let checked = 0;
	for (let b = 0; b < S; b += 1) {
		for (let a = 0; a < S; a += 1) {
			const { x, y } = sampleAt(ti, tj, a, b);
			const k = b * S + a;
			const { id, cells, overland } = measured(made, x, y);
			// On an edge itself a sample is either side's, and its hair's breadth of distance either's.
			if (cells < 0.01) continue;
			const number = realms.holders[k] ?? 0;
			expect(number === 0 ? undefined : present[number - 1], `holder at ${a},${b}`).toBe(id);
			if (number > 0) {
				const color = polities.find((polity) => polity.id === id)?.color;
				expect(realms.colors[number - 1]).toBe(color);
			}
			const kept = id === undefined ? UNHELD_CELLS : HELD_CELLS;
			const expected = Math.min(cells, kept);
			const within = cells < UNHELD_CELLS ? EXACT : RECKONED;
			expect(Math.abs((realms.edges[k] ?? 0) - expected), `edge at ${a},${b}`).toBeLessThanOrEqual(
				within,
			);
			// Whether an edge runs overland is said as far as a line reaches from it.
			if (cells < UNHELD_CELLS - 0.01) {
				const [may, mayNot] = overland;
				expect(realms.overland[k] === 1 ? may : mayNot, `overland at ${a},${b}`).toBe(true);
			}
			checked += 1;
		}
	}
	return checked;
}

/** The polities that hold a sample of a tile, by a lookup of every sample in the outlines. */
function holdersOf(made: Territories, ti: number, tj: number): Set<string> {
	const known = new Set<string>();
	for (let b = 0; b < S; b++) {
		for (let a = 0; a < S; a++) {
			const { x, y } = sampleAt(ti, tj, a, b);
			for (const [id, outline] of made.outlines) {
				if (regionAt(outline, x * UNITS_PER_M, y * UNITS_PER_M)) known.add(id);
			}
		}
	}
	return known;
}

function tilesOf(
	made: Territories,
	heights: Heights,
	polities = POLITIES,
	cache = new RealmCache(),
): RealmTiles {
	return realmTiles(made, polities, heights, VIEW, cache);
}

describe('whose land a tile’s ground is', () => {
	const made = held([WEST, EAST, NORTH]);
	/** Tiles on the river in the south, on the overland border, where the three meet, and on the east shore. */
	const spots = {
		river: tileAt(0, 150_000),
		overland: tileAt(-250_000, -300_000),
		meeting: tileAt(0, -300_000),
		shore: tileAt(ISLAND_M, 0),
	};
	const heights = ground(Object.values(spots));
	const tiles = tilesOf(made, heights);

	it.each(Object.entries(spots))(
		'says what a measure of every edge says, on the %s',
		(_, [ti, tj]) => {
			const tile = tiles.get(tileKey(ti, tj));
			if (!tile) throw new Error('the tile has realms');
			expect(expectMeasured(made, POLITIES, ti, tj, tile.realms)).toBeGreaterThan(S * S * 0.9);
		},
	);

	it('tells an overland border from one a river carries and from a shore', () => {
		const flagsOn = ([ti, tj]: [number, number]) => {
			const { overland, edges } = tiles.get(tileKey(ti, tj))?.realms ?? {};
			let near = 0;
			let flagged = 0;
			for (let k = 0; k < S * S; k++) {
				if ((edges?.[k] ?? HELD_CELLS) >= 1) continue;
				near += 1;
				flagged += overland?.[k] ?? 0;
			}
			return { near, flagged };
		};
		expect(flagsOn(spots.overland).flagged).toBe(flagsOn(spots.overland).near);
		expect(flagsOn(spots.overland).near).toBeGreaterThan(S);
		expect(flagsOn(spots.river)).toMatchObject({ flagged: 0 });
		expect(flagsOn(spots.river).near).toBeGreaterThan(S);
		expect(flagsOn(spots.shore)).toMatchObject({ flagged: 0 });
		expect(flagsOn(spots.shore).near).toBeGreaterThan(S);
	});

	it('numbers the realms on a tile by their ids, and gives each its color', () => {
		const meeting = tiles.get(tileKey(...spots.meeting))?.realms;
		expect([...(meeting?.colors ?? [])]).toEqual([3, 5, 1]);
		const river = tiles.get(tileKey(...spots.river))?.realms;
		expect([...(river?.colors ?? [])]).toEqual([3, 1]);
		// The shore's tile holds one realm, whatever number it has elsewhere.
		const shore = tiles.get(tileKey(...spots.shore))?.realms;
		expect([...(shore?.colors ?? [])]).toEqual([3]);
		expect(new Set(shore?.holders)).toEqual(new Set([0, 1]));
	});

	it('gives a polity whose color the style has none for no color, and still its ground', () => {
		const odd = POLITIES.map((polity) =>
			polity.id === 'e_west' ? { ...polity, color: 9 } : polity,
		);
		const river = tilesOf(made, heights, odd).get(tileKey(...spots.river))?.realms;
		expect([...(river?.colors ?? [])]).toEqual([3, 0]);
		expect(new Set(river?.holders)).toEqual(new Set([1, 2]));
	});

	it('says nothing of a tile no edge comes near: deep inside a realm, and out at sea', () => {
		const inside = tileAt(300_000, 150_000);
		const atSea = tileAt(ISLAND_M * 1.6, 0);
		const quiet = tilesOf(made, ground([inside, atSea, spots.river]));
		expect([...quiet.keys()]).toEqual([tileKey(...spots.river)]);
	});

	it('measures ground no one holds only as far as a line reaches', () => {
		const frontier = held([WEST]);
		// A tile the river crosses near its east side: the west's land to one side, no one's to the other.
		const [ti, tj] = tileAt(-40_000, -150_000);
		const realms = tilesOf(frontier, ground([[ti, tj]])).get(tileKey(ti, tj))?.realms;
		if (!realms) throw new Error('the tile has realms');
		let farthestUnheld = 0;
		let farthestHeld = 0;
		for (let k = 0; k < S * S; k++) {
			const edge = realms.edges[k] ?? 0;
			if (realms.holders[k] === 0) farthestUnheld = Math.max(farthestUnheld, edge);
			else farthestHeld = Math.max(farthestHeld, edge);
		}
		expect(farthestUnheld).toBe(UNHELD_CELLS);
		expect(farthestHeld).toBe(HELD_CELLS);
		expect(expectMeasured(frontier, POLITIES, ti, tj, realms)).toBeGreaterThan(S * S * 0.9);
	});

	it('agrees with the tile beside it on the samples they share', () => {
		const [ti, tj] = spots.meeting;
		const both = tilesOf(made, ground([spots.meeting, [ti + 1, tj]]));
		const west = both.get(tileKey(ti, tj))?.realms;
		const east = both.get(tileKey(ti + 1, tj))?.realms;
		if (!west || !east) throw new Error('both tiles have realms');
		for (let b = 0; b < S; b++) {
			// The west tile's last samples are the east tile's first.
			for (let a = 0; a < S - T; a++) {
				const here = b * S + a + T;
				const there = b * S + a;
				expect(Math.abs((west.edges[here] ?? 0) - (east.edges[there] ?? 0))).toBeLessThanOrEqual(
					RECKONED,
				);
				const colorOf = (realms: TileRealms, k: number) => {
					const number = realms.holders[k] ?? 0;
					return number > 0 ? realms.colors[number - 1] : 0;
				};
				// On an edge itself either tile may say either side: elsewhere they say the same realm.
				if ((west.edges[here] ?? 0) > 0.01) expect(colorOf(west, here)).toBe(colorOf(east, there));
			}
		}
	});

	it('keeps a tile while the edges near it stand, and is then the very answer it was', () => {
		const cache = new RealmCache();
		const all = ground(Object.values(spots));
		const first = tilesOf(made, all, POLITIES, cache);
		expect(cache.worked).toBe(4);
		expect(tilesOf(made, all, POLITIES, cache)).toBe(first);
		expect(cache.worked).toBe(4);
		// The north gives up a patch in the far west: the tiles away from it are the objects they were.
		const patched = held([WEST, EAST, NORTH, paint(null, -FAR, -FAR, -400_000, -420_000)]);
		const after = tilesOf(patched, all, POLITIES, cache);
		expect(after).not.toBe(first);
		for (const spot of [spots.river, spots.shore, spots.meeting]) {
			expect(after.get(tileKey(...spot))).toBe(first.get(tileKey(...spot)));
		}
		expect(after).toEqual(tilesOf(patched, all));
	});

	it('is the very answer it was when only the ground under the same tiles changed', () => {
		const cache = new RealmCache();
		const first = tilesOf(made, ground(Object.values(spots)), POLITIES, cache);
		// Other heights on the same tiles: nothing here reads them.
		expect(tilesOf(made, ground(Object.values(spots)), POLITIES, cache)).toBe(first);
		expect(cache.worked).toBe(4);
		// One tile fewer, and the tiles in another order: each is another ground to work out.
		const fewer = ground(Object.values(spots).slice(1));
		expect(tilesOf(made, fewer, POLITIES, cache)).not.toBe(first);
		const turned = ground(Object.values(spots).reverse());
		const after = tilesOf(made, turned, POLITIES, cache);
		expect([...after.keys()]).toEqual([...tilesOf(made, turned).keys()]);
	});

	it('gives a tile a new key when a realm on it changes color, and leaves the others be', () => {
		const cache = new RealmCache();
		const all = ground(Object.values(spots));
		const first = tilesOf(made, all, POLITIES, cache);
		const recolored = POLITIES.map((polity) =>
			polity.id === 'e_north' ? { ...polity, color: 2 } : polity,
		);
		const after = tilesOf(made, all, recolored, cache);
		for (const spot of [spots.river, spots.shore]) {
			expect(after.get(tileKey(...spot))).toBe(first.get(tileKey(...spot)));
		}
		const meeting = after.get(tileKey(...spots.meeting));
		expect(meeting?.key).not.toBe(first.get(tileKey(...spots.meeting))?.key);
		expect([...(meeting?.realms.colors ?? [])]).toEqual([3, 2, 1]);
	});

	it('has no realms where no one holds any land', () => {
		const none = held([WEST], []);
		const cache = new RealmCache();
		expect(tilesOf(none, heights, [], cache).size).toBe(0);
		expect(cache.worked).toBe(0);
	});

	it('says what a measure of every edge says, whatever is painted', () => {
		const stroke = fc.record({
			holder: fc.constantFrom('e_west', 'e_east', 'e_north', null),
			x: fc.integer({ min: -500_000, max: 500_000 }),
			y: fc.integer({ min: -500_000, max: 500_000 }),
			half: fc.integer({ min: 40_000, max: 350_000 }),
		});
		const spot = fc.record({
			x: fc.integer({ min: -450_000, max: 450_000 }),
			y: fc.integer({ min: -450_000, max: 450_000 }),
		});
		fc.assert(
			fc.property(fc.array(stroke, { minLength: 1, maxLength: 5 }), spot, (strokes, at) => {
				const ops = strokes.map(({ holder, x, y, half }) =>
					paint(holder, x - half, y - half, x + half, y + half),
				);
				const painted = held(ops);
				const [ti, tj] = tileAt(at.x, at.y);
				const tile = tilesOf(painted, ground([[ti, tj]])).get(tileKey(ti, tj));
				if (tile) {
					expectMeasured(painted, POLITIES, ti, tj, tile.realms);
					return;
				}
				// A tile with no realms has no sample near enough to an edge for anything to show.
				for (let b = 0; b < S; b += 6) {
					for (let a = 0; a < S; a += 6) {
						const { x, y } = sampleAt(ti, tj, a, b);
						const { id, cells } = measured(painted, x, y);
						expect(cells).toBeGreaterThanOrEqual(
							(id === undefined ? UNHELD_CELLS : HELD_CELLS) - RECKONED,
						);
					}
				}
			}),
			{ numRuns: 12 },
		);
	});
});
