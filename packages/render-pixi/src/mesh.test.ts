import { SURFACE_MARGIN, SURFACE_SAMPLES, SURFACE_TILE_CELLS } from '@map/scene';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CORNERS, meshIndices, PATCH_CELLS, PATCHES, STRIDES, tileRelief } from './mesh';

const T = SURFACE_TILE_CELLS;
const S = SURFACE_SAMPLES;
const FULL_TRIANGLES = T * T * 2;
const COARSEST = STRIDES.at(-1) ?? 1;
/** A tile that is level everywhere is two triangles to a patch at its coarsest. */
const FEWEST_TRIANGLES = PATCHES * PATCHES * (PATCH_CELLS / COARSEST) ** 2 * 2;
/** Rounding in single precision, on heights of a few thousand meters. */
const ROUNDING_M = 0.01;
/** Rounding where the heights are whole numbers and the arithmetic on them is exact. */
const EXACT_M = 1e-6;
/**
 * The drawn surface is read off at the grid's corners and at this many places to a cell's
 * side, so what is drawn within a cell counts as well as what is drawn at its corners.
 */
const READINGS_PER_CELL = 4;
const READINGS = T * READINGS_PER_CELL + 1;
/** Columns the drawing order is checked along: two to a cell, clear of the grid's own lines. */
const ORDER_COLUMNS = T * 2;
/** Rounding in where a column crosses a triangle's side, in cells. */
const SAME_PLACE = 1e-9;

type Ground = (c: number, r: number) => number;
type Triangle = [number, number, number];

/** Height samples of a tile whose ground is a function of its cells, margins included. */
function samples(height: Ground): Float32Array {
	const heights = new Float32Array(S * S);
	for (let b = 0; b < S; b++) {
		for (let a = 0; a < S; a++) {
			heights[b * S + a] = height(a - SURFACE_MARGIN, b - SURFACE_MARGIN);
		}
	}
	return heights;
}

/** Ground that is smooth in places and rough in others: swells, a ridge, and chop in one corner. */
function rolling(seed: number, roughM: number): Ground {
	return (c, r) => {
		const swell = 40 * Math.sin((c + seed) / 9) * Math.cos((r - seed) / 11);
		const ridge = roughM * Math.max(0, 1 - Math.abs(c - 20 - (seed % 7)) / 6);
		const chop = c > 40 && r > 36 ? roughM * Math.sin(c * 1.7 + seed) * Math.sin(r * 2.3) : 0;
		return 200 + swell + ridge + chop;
	};
}

/**
 * A jagged range standing on ground that is exactly level, south and east of a corner. Its
 * heights are whole numbers, so level ground departs from a coarser drawing by exactly nothing.
 */
function range(seed: number, west: number, north: number): Ground {
	return (c, r) => (c < west || r < north ? 300 : 300 + 100 * ((c * 7 + r * 13 + seed) % 9));
}

type Shape =
	| { kind: 'rolling'; seed: number; roughM: number }
	| { kind: 'range'; seed: number; west: number; north: number };

const groundOf = (shape: Shape): Ground =>
	shape.kind === 'rolling'
		? rolling(shape.seed, shape.roughM)
		: range(shape.seed, shape.west, shape.north);

const seeds = fc.integer({ min: 0, max: 1_000 });
/** Where a range begins: anywhere across a tile, or just beyond either side of it. */
const starts = fc.integer({ min: -PATCH_CELLS, max: T + PATCH_CELLS });
const shapes: fc.Arbitrary<Shape> = fc.oneof(
	fc.record({
		kind: fc.constant('rolling' as const),
		seed: seeds,
		// Ground with no rough part, where edges go coarse beside patches that do not, is always among the cases.
		roughM: fc.oneof(fc.constant(0), fc.double({ min: 0, max: 3_000, noNaN: true })),
	}),
	fc.record({ kind: fc.constant('range' as const), seed: seeds, west: starts, north: starts }),
);
const cases = fc.record({
	shape: shapes,
	withinM: fc.oneof(fc.constant(0), fc.double({ min: 0, max: 800, noNaN: true })),
	finest: fc.constantFrom(...STRIDES),
});

const column = (corner: number) => corner % CORNERS;
const row = (corner: number) => Math.floor(corner / CORNERS);

function triangles(indices: Uint16Array): Triangle[] {
	const list: Triangle[] = [];
	for (let k = 0; k < indices.length; k += 3) {
		list.push([indices[k] ?? 0, indices[k + 1] ?? 0, indices[k + 2] ?? 0]);
	}
	return list;
}

const drawnWith = (heights: Float32Array, withinM: number, finest: number): Triangle[] =>
	triangles(meshIndices(tileRelief(heights), withinM, finest));

/** A grid through every corner, cut as the renderer always cut it. */
function fullGrid(): Triangle[] {
	const list: Triangle[] = [];
	for (let r = 0; r < T; r++) {
		for (let c = 0; c < T; c++) {
			const northWest = r * CORNERS + c;
			list.push([northWest, northWest + 1, northWest + CORNERS]);
			list.push([northWest + 1, northWest + CORNERS + 1, northWest + CORNERS]);
		}
	}
	return list;
}

/** Twice the area of the triangle between three points; its sign is its winding. */
function doubled(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
	return (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
}

/** Twice a triangle's area on the grid, in cells. */
function doubledArea([a, b, c]: Triangle): number {
	return doubled(column(a), row(a), column(b), row(b), column(c), row(c));
}

/** How often each edge between two corners is used, by the pair of corners in order. */
function edgeUses(list: Triangle[]): Map<string, number> {
	const uses = new Map<string, number>();
	for (const [a, b, c] of list) {
		for (const [from, to] of [
			[a, b],
			[b, c],
			[c, a],
		] as const) {
			const key = from < to ? `${from}-${to}` : `${to}-${from}`;
			uses.set(key, (uses.get(key) ?? 0) + 1);
		}
	}
	return uses;
}

/**
 * The height a mesh draws at every reading across the tile, row by row: read off the
 * triangle that holds the reading. Places are counted in readings, so they stay whole numbers.
 */
function drawnSurface(list: Triangle[], heights: Float32Array): Float64Array {
	const at = (corner: number) =>
		heights[(row(corner) + SURFACE_MARGIN) * S + column(corner) + SURFACE_MARGIN] ?? 0;
	const drawn = new Float64Array(READINGS * READINGS).fill(Number.NaN);
	for (const [a, b, c] of list) {
		const ax = column(a) * READINGS_PER_CELL;
		const ay = row(a) * READINGS_PER_CELL;
		const bx = column(b) * READINGS_PER_CELL;
		const by = row(b) * READINGS_PER_CELL;
		const cx = column(c) * READINGS_PER_CELL;
		const cy = row(c) * READINGS_PER_CELL;
		const area = doubled(ax, ay, bx, by, cx, cy);
		for (let y = Math.min(ay, by, cy); y <= Math.max(ay, by, cy); y++) {
			for (let x = Math.min(ax, bx, cx); x <= Math.max(ax, bx, cx); x++) {
				// Shares of each corner of the triangle: all within 0 to 1 inside it.
				const toA = doubled(x, y, bx, by, cx, cy) / area;
				const toB = doubled(ax, ay, x, y, cx, cy) / area;
				const toC = 1 - toA - toB;
				if (toA < 0 || toB < 0 || toC < 0) continue;
				drawn[y * READINGS + x] = toA * at(a) + toB * at(b) + toC * at(c);
			}
		}
	}
	return drawn;
}

/** The most two drawn surfaces differ by at any reading; not a number where either is undrawn. */
function farthestApart(one: Float64Array, other: Float64Array): number {
	let most = 0;
	for (let k = 0; k < one.length; k++) {
		const apart = Math.abs((one[k] ?? 0) - (other[k] ?? 0));
		if (!(apart <= most)) most = apart;
	}
	return most;
}

/**
 * How far out of order a mesh's triangles come, in cells: along each column checked, every
 * triangle should begin where the one drawn before it on that column ended, from the tile's
 * north side to its south. Anything more means nearer ground can be drawn under farther.
 */
function outOfOrderBy(list: Triangle[]): number {
	const reached = new Float64Array(ORDER_COLUMNS);
	let most = 0;
	for (const triangle of list) {
		const xs = triangle.map(column);
		const ys = triangle.map(row);
		const first = Math.ceil((Math.min(...xs) - 0.25) * 2);
		const last = Math.floor((Math.max(...xs) - 0.25) * 2);
		for (let k = first; k <= last; k++) {
			const x = k / 2 + 0.25;
			let top = Number.POSITIVE_INFINITY;
			let bottom = Number.NEGATIVE_INFINITY;
			for (let from = 0; from < 3; from++) {
				const to = (from + 1) % 3;
				const fromX = xs[from] ?? 0;
				const toX = xs[to] ?? 0;
				if ((fromX - x) * (toX - x) >= 0) continue;
				const fromY = ys[from] ?? 0;
				const y = fromY + (((ys[to] ?? 0) - fromY) * (x - fromX)) / (toX - fromX);
				top = Math.min(top, y);
				bottom = Math.max(bottom, y);
			}
			most = Math.max(most, Math.abs(top - (reached[k] ?? 0)));
			reached[k] = bottom;
		}
	}
	for (const end of reached) most = Math.max(most, Math.abs(end - T));
	return most;
}

describe('meshIndices', () => {
	it('judges a border by ground that the tiles on both sides hold', () => {
		expect(SURFACE_MARGIN).toBeGreaterThanOrEqual(PATCH_CELLS / 2);
	});

	it('draws every corner exactly as a full grid does when nothing may be lost', () => {
		const drawn = drawnWith(samples(rolling(3, 2_000)), 0, 1).map((triangle) => triangle.join());
		expect(drawn).toHaveLength(FULL_TRIANGLES);
		expect(new Set(drawn)).toEqual(new Set(fullGrid().map((triangle) => triangle.join())));
	});

	it('keeps a range as a full grid draws it, where it stands beside level ground', () => {
		// The range begins partway into a patch, three cells from the level line beside it.
		const heights = samples(range(5, PATCH_CELLS * 3 + 3, PATCH_CELLS * 2 + 3));
		const list = drawnWith(heights, 0, 1);
		expect(list.length).toBeLessThan(FULL_TRIANGLES);
		expect(
			farthestApart(drawnSurface(list, heights), drawnSurface(fullGrid(), heights)),
		).toBeLessThanOrEqual(EXACT_M);
	});

	it('covers the tile once, with no gap and no overlap, whatever the ground and the leave', () => {
		fc.assert(
			fc.property(cases, ({ shape, withinM, finest }) => {
				const list = drawnWith(samples(groundOf(shape)), withinM, finest);
				const areas = list.map(doubledArea);
				// All wound one way, none flat, and together exactly the tile.
				expect(areas.every((area) => area > 0)).toBe(true);
				expect(areas.reduce((sum, area) => sum + area, 0)).toBe(T * T * 2);
				// An edge inside the tile lies between two triangles; one on its border bounds one.
				const misused = [...edgeUses(list)].filter(([edge, uses]) => {
					const [from = 0, to = 0] = edge.split('-').map(Number);
					const outside =
						(column(from) === column(to) && (column(from) === 0 || column(from) === T)) ||
						(row(from) === row(to) && (row(from) === 0 || row(from) === T));
					return uses !== (outside ? 1 : 2);
				});
				expect(misused).toEqual([]);
			}),
			{ numRuns: 40 },
		);
	});

	it('draws the ground within the leave of where a full grid draws it, everywhere', () => {
		const full = fullGrid();
		fc.assert(
			fc.property(cases, ({ shape, withinM }) => {
				const heights = samples(groundOf(shape));
				const drawn = drawnSurface(drawnWith(heights, withinM, 1), heights);
				expect(farthestApart(drawn, drawnSurface(full, heights))).toBeLessThanOrEqual(
					withinM + ROUNDING_M,
				);
			}),
			{ numRuns: 40 },
		);
	});

	it('comes north to south along every column, so nearer ground is drawn over farther', () => {
		expect(outOfOrderBy(fullGrid())).toBeLessThanOrEqual(SAME_PLACE);
		fc.assert(
			fc.property(cases, ({ shape, withinM, finest }) => {
				const list = drawnWith(samples(groundOf(shape)), withinM, finest);
				expect(outOfOrderBy(list)).toBeLessThanOrEqual(SAME_PLACE);
			}),
			{ numRuns: 40 },
		);
	});

	it('draws a shared border through the same corners from either side', () => {
		fc.assert(
			fc.property(cases, ({ shape, withinM, finest }) => {
				const height = groundOf(shape);
				// Two tiles side by side, then one above the other: the second's ground is the first's, a tile over.
				const here = meshIndices(tileRelief(samples(height)), withinM, finest);
				const east = meshIndices(tileRelief(samples((c, r) => height(c + T, r))), withinM, finest);
				const south = meshIndices(tileRelief(samples((c, r) => height(c, r + T))), withinM, finest);
				const along = (
					indices: Uint16Array,
					across: (corner: number) => number,
					line: number,
					place: (corner: number) => number,
				) =>
					[...new Set([...indices].filter((corner) => across(corner) === line).map(place))].sort(
						(a, b) => a - b,
					);
				expect(along(here, column, T, row)).toEqual(along(east, column, 0, row));
				expect(along(here, row, T, column)).toEqual(along(south, row, 0, column));
			}),
			{ numRuns: 40 },
		);
	});

	it('draws level ground with the fewest triangles, and keeps every corner of rough ground', () => {
		const level = meshIndices(tileRelief(samples(() => 300)), 1, 1);
		expect(level.length / 3).toBe(FEWEST_TRIANGLES);
		const rough: Ground = (c, r) => (c < T / 2 ? 300 : 300 + 900 * ((c + r) % 2));
		const mixed = drawnWith(samples(rough), 1, 1);
		const corners = new Set(mixed.flat());
		// Every corner well inside the rough half is drawn; the level half needs few.
		const undrawn: number[] = [];
		for (let r = 0; r <= T; r++) {
			for (let c = T / 2 + PATCH_CELLS; c <= T; c++) {
				if (!corners.has(r * CORNERS + c)) undrawn.push(r * CORNERS + c);
			}
		}
		expect(undrawn).toEqual([]);
		// The level half is at its coarsest two patches clear of the rough ground: the patch next
		// to a rough one shares its edge, and is joined to it corner for corner.
		const levelColumns = T / 2 / PATCH_CELLS - 2;
		const inLevelHalf = mixed.filter((triangle) =>
			triangle.every((corner) => column(corner) <= levelColumns * PATCH_CELLS),
		);
		expect(inLevelHalf).toHaveLength((FEWEST_TRIANGLES * levelColumns) / PATCHES);
		expect(mixed.length).toBeLessThan(FULL_TRIANGLES);
	});

	it('draws nothing finer than the finest stride asked for', () => {
		const rough = tileRelief(samples(rolling(5, 3_000)));
		for (const finest of STRIDES) {
			const offGrid = [...new Set(meshIndices(rough, 0, finest))].filter(
				(corner) => column(corner) % finest !== 0 || row(corner) % finest !== 0,
			);
			expect(offGrid).toEqual([]);
		}
	});
});
