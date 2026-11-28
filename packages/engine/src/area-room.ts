// The room a name has inside an area (PLAN D83): the area laid on a grid of square cells, each
// knowing how far its middle lies from the area's edge, by an exact distance transform; and
// the corridor through it along a way across the page, which the name is laid along. Only
// + - * / and sqrt are used, and cells are read in a fixed order, so every browser finds the
// same room.
import type { Bounds } from '@map/scene';
import type { Path64 } from 'clipper2-ts';

/** An area on a grid of square cells. */
export interface Room {
	/** The middle of the first cell, in world meters. */
	x0: number;
	y0: number;
	cellM: number;
	columns: number;
	rows: number;
	/** How far each cell's middle lies inside the area, in meters, row by row from the north; 0 outside it. */
	depth: Float64Array;
	/** How much of the map the area covers, in square meters, as the grid sees it. */
	areaM2: number;
	/** The deepest any cell lies. */
	deepestM: number;
}

/**
 * What an area is: inside its rings by the even-odd rule, or outside them all, and within a
 * round where one is given: a sea's reach is the water within it.
 */
export interface AreaShape {
	/** What tells this ground from any other: two shapes with one key lay out the very same room. */
	key: string;
	/** In world units. */
	rings: readonly Path64[];
	outside?: boolean;
	/** In world meters. */
	round?: { x: number; y: number; radiusM: number };
	/** What of the map the area lies in, in world meters: the grid is laid over it. */
	bounds: Bounds;
}

/** A way across the page: a unit vector, x east and y down the page. */
export interface Way {
	ux: number;
	uy: number;
}

/**
 * The room along a way through an area, from a point: in bins a cell apart along the way, where
 * the room across it begins and ends. Across runs a quarter turn clockwise from along: for a
 * way east, south.
 */
export interface Corridor {
	way: Way;
	/** The point it is measured from, in world meters. */
	x: number;
	y: number;
	/** How far along the way the first bin's middle lies from the point. */
	fromU: number;
	stepM: number;
	/** For each bin, where the room across it begins and ends. */
	lo: Float64Array;
	hi: Float64Array;
	/** The bin it was begun from: the one nearest the point. */
	from: number;
}

/**
 * The edge between a cell inside and one outside lies about halfway between their middles: a
 * cell's room is its distance to the nearest cell outside, less this share of a cell.
 */
const EDGE_OF_CELL = 0.5;
/** Cells along a bin closer than this many cells across belong to one run of room. */
const RUN_GAP_CELLS = 2;
const HALF = 0.5;

/**
 * An area on a grid of cells `cellM` wide, with a cell's margin round its bounds that is never
 * inside: every cell inside has an edge to measure to.
 */
export function roomOf(shape: AreaShape, quantumM: number, cellM: number): Room {
	const { bounds } = shape;
	const columns = Math.ceil((bounds.maxX - bounds.minX) / cellM) + 3;
	const rows = Math.ceil((bounds.maxY - bounds.minY) / cellM) + 3;
	const x0 = bounds.minX - cellM;
	const y0 = bounds.minY - cellM;
	const inside = insideCells(shape, quantumM, { x0, y0, cellM, columns, rows });
	const squared = squaredDistances(inside, columns, rows);
	const depth = new Float64Array(columns * rows);
	let count = 0;
	let deepestM = 0;
	for (let k = 0; k < depth.length; k++) {
		if (!inside[k]) continue;
		count += 1;
		const room = Math.max(0, (Math.sqrt(squared[k] ?? 0) - EDGE_OF_CELL) * cellM);
		depth[k] = room;
		if (room > deepestM) deepestM = room;
	}
	return { x0, y0, cellM, columns, rows, depth, areaM2: count * cellM * cellM, deepestM };
}

interface Grid {
	x0: number;
	y0: number;
	cellM: number;
	columns: number;
	rows: number;
}

/**
 * Which cells' middles lie in the area. Each row is crossed by the rings' edges once, sorted by
 * row first, so a long coast is read once and not once a row; a crossing west of the grid only
 * turns the row's start inside or out.
 */
function insideCells(shape: AreaShape, quantumM: number, grid: Grid): Uint8Array {
	const { x0, y0, cellM, columns, rows } = grid;
	const inside = new Uint8Array(columns * rows);
	const rowY = new Float64Array(rows);
	for (let j = 0; j < rows; j++) rowY[j] = (y0 + j * cellM) / quantumM;
	const westU = x0 / quantumM;
	const eastU = (x0 + (columns - 1) * cellM) / quantumM;
	const crossings: number[][] = Array.from({ length: rows }, () => []);
	const flips = new Uint8Array(rows);
	const cellU = cellM / quantumM;
	for (const ring of shape.rings) {
		let a = ring[ring.length - 1];
		for (const b of ring) {
			if (a && a.y !== b.y) {
				const low = Math.min(a.y, b.y);
				const high = Math.max(a.y, b.y);
				// The rows a crossing may fall in, one more either side for rounding; each is told exactly.
				const from = Math.max(0, Math.floor((low - (rowY[0] ?? 0)) / cellU) - 1);
				const to = Math.min(rows - 1, Math.ceil((high - (rowY[0] ?? 0)) / cellU) + 1);
				for (let j = from; j <= to; j++) {
					const y = rowY[j] ?? 0;
					if (a.y > y === b.y > y) continue;
					const x = a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y);
					if (x < westU) flips[j] = (flips[j] ?? 0) ^ 1;
					else if (x <= eastU) crossings[j]?.push(x);
				}
			}
			a = b;
		}
	}
	const round = shape.round;
	for (let j = 1; j < rows - 1; j++) {
		const row = (crossings[j] ?? []).sort((p, q) => p - q);
		let parity = flips[j] ?? 0;
		let next = 0;
		const y = y0 + j * cellM;
		for (let i = 1; i < columns - 1; i++) {
			const x = x0 + i * cellM;
			const xU = x / quantumM;
			while (next < row.length && (row[next] ?? 0) <= xU) {
				parity ^= 1;
				next += 1;
			}
			let within = shape.outside ? parity === 0 : parity === 1;
			if (within && round) {
				const dx = x - round.x;
				const dy = y - round.y;
				within = dx * dx + dy * dy <= round.radiusM * round.radiusM;
			}
			if (within) inside[j * columns + i] = 1;
		}
	}
	return inside;
}

/**
 * Each cell's squared distance, in cells, to the nearest cell outside the area: exact, by the
 * transform of Felzenszwalb and Huttenlocher, down the columns and then along the rows.
 */
function squaredDistances(inside: Uint8Array, columns: number, rows: number): Float64Array {
	const f = new Float64Array(columns * rows);
	// Farther than any two cells of the grid lie apart, and small enough to sum exactly.
	const unreached = (columns + rows) * (columns + rows);
	for (let k = 0; k < f.length; k++) f[k] = inside[k] ? unreached : 0;
	const longest = Math.max(columns, rows);
	const line = new Float64Array(longest);
	const out = new Float64Array(longest);
	const hull = new Int32Array(longest);
	const bounds = new Float64Array(longest + 1);
	for (let i = 0; i < columns; i++) {
		for (let j = 0; j < rows; j++) line[j] = f[j * columns + i] ?? 0;
		transform(line, rows, out, hull, bounds);
		for (let j = 0; j < rows; j++) f[j * columns + i] = out[j] ?? 0;
	}
	for (let j = 0; j < rows; j++) {
		for (let i = 0; i < columns; i++) line[i] = f[j * columns + i] ?? 0;
		transform(line, columns, out, hull, bounds);
		for (let i = 0; i < columns; i++) f[j * columns + i] = out[i] ?? 0;
	}
	return f;
}

/**
 * The squared distance transform of one line: the lower envelope of the parabolas rooted at
 * each value. The first bound lies west of every crossing, so the envelope always keeps one.
 */
function transform(
	f: Float64Array,
	n: number,
	out: Float64Array,
	hull: Int32Array,
	bounds: Float64Array,
): void {
	let k = 0;
	hull[0] = 0;
	bounds[0] = Number.NEGATIVE_INFINITY;
	bounds[1] = Number.POSITIVE_INFINITY;
	for (let q = 1; q < n; q++) {
		const fq = (f[q] ?? 0) + q * q;
		const crossing = (v: number) => (fq - ((f[v] ?? 0) + v * v)) / (2 * q - 2 * v);
		let s = crossing(hull[k] ?? 0);
		while (s <= (bounds[k] ?? 0)) {
			k -= 1;
			s = crossing(hull[k] ?? 0);
		}
		k += 1;
		hull[k] = q;
		bounds[k] = s;
		bounds[k + 1] = Number.POSITIVE_INFINITY;
	}
	k = 0;
	for (let q = 0; q < n; q++) {
		while ((bounds[k + 1] ?? 0) < q) k += 1;
		const v = hull[k] ?? 0;
		out[q] = (q - v) * (q - v) + (f[v] ?? 0);
	}
}

/** How far a point of the map lies inside the area, in meters, as the cell it falls in says; 0 off the grid. */
export function depthAt(room: Room, x: number, y: number): number {
	const i = Math.round((x - room.x0) / room.cellM);
	const j = Math.round((y - room.y0) / room.cellM);
	if (i < 0 || j < 0 || i >= room.columns || j >= room.rows) return 0;
	return room.depth[j * room.columns + i] ?? 0;
}

/** A run of room across a bin: where it begins and ends across the way, from the grid's first cell. */
interface Run {
	lo: number;
	hi: number;
}

/**
 * The room along a way through a whole room: its cells at least `needM` deep sorted into bins a
 * cell apart along the way, each bin's cells joined into runs across it. Worked out once for a
 * room, a depth and a way, and shared by every name set there.
 */
interface Runs {
	first: number;
	bins: Run[][];
}

const runsKept = new WeakMap<Room, Map<string, Runs | null>>();

function runsAlong(room: Room, needM: number, { ux, uy }: Way): Runs | undefined {
	const key = `${needM}\n${ux}\n${uy}`;
	let kept = runsKept.get(room);
	if (!kept) {
		kept = new Map();
		runsKept.set(room, kept);
	}
	const found = kept.get(key);
	if (found !== undefined) return found ?? undefined;
	const { cellM, columns, rows, depth } = room;
	let first = Number.POSITIVE_INFINITY;
	let last = Number.NEGATIVE_INFINITY;
	const deep: number[] = [];
	for (let j = 0; j < rows; j++) {
		for (let i = 0; i < columns; i++) {
			if ((depth[j * columns + i] ?? 0) < needM) continue;
			const dx = i * cellM;
			const dy = j * cellM;
			const bin = Math.round((dx * ux + dy * uy) / cellM);
			deep.push(bin, dy * ux - dx * uy);
			if (bin < first) first = bin;
			if (bin > last) last = bin;
		}
	}
	if (deep.length === 0) {
		kept.set(key, null);
		return undefined;
	}
	const across: number[][] = Array.from({ length: last - first + 1 }, () => []);
	for (let k = 0; k + 1 < deep.length; k += 2)
		across[(deep[k] ?? 0) - first]?.push(deep[k + 1] ?? 0);
	const bins = across.map((vs) => {
		vs.sort((a, b) => a - b);
		const runs: Run[] = [];
		for (const v of vs) {
			const run = runs[runs.length - 1];
			if (run && v - run.hi <= RUN_GAP_CELLS * cellM) run.hi = v;
			else runs.push({ lo: v, hi: v });
		}
		return runs.map(({ lo, hi }) => ({ lo: lo - cellM * HALF, hi: hi + cellM * HALF }));
	});
	const runs = { first, bins };
	kept.set(key, runs);
	return runs;
}

/**
 * The corridor along a way through the room from a point: every bin whose room is at least
 * `needM` deep somewhere, joined to the next bin's by room they share across, starting from
 * the run nearest the point. Nothing where no cell is so deep.
 */
export function corridorOf(
	room: Room,
	needM: number,
	from: { x: number; y: number },
	way: Way,
): Corridor | undefined {
	const runs = runsAlong(room, needM, way);
	if (!runs) return undefined;
	const { cellM, x0, y0 } = room;
	const { ux, uy } = way;
	const { first, bins } = runs;
	const au = (from.x - x0) * ux + (from.y - y0) * uy;
	const av = (from.y - y0) * ux - (from.x - x0) * uy;
	// The run nearest the point: bins are looked at outward from the point's own, until a bin
	// lies farther along than the nearest run found lies away.
	const own = Math.round(au / cellM);
	let start: { bin: number; run: Run; apart: number } | undefined;
	for (let reach = 0; reach < bins.length + Math.abs(own - first); reach++) {
		if (start && (reach - 1) * cellM > start.apart) break;
		for (const bin of reach === 0 ? [own] : [own - reach, own + reach]) {
			const du = bin * cellM - au;
			for (const run of bins[bin - first] ?? []) {
				const dv = Math.max(0, run.lo - av, av - run.hi);
				const apart = Math.sqrt(du * du + dv * dv);
				if (!start || apart < start.apart) start = { bin, run, apart };
			}
		}
	}
	if (!start) return undefined;
	// Each bin's room is the run that shares most across with the bin before it.
	const follow = (step: number): Run[] => {
		const found: Run[] = [];
		let at = start.run;
		for (let bin = start.bin + step; bin >= first && bin < first + bins.length; bin += step) {
			let best: { run: Run; shared: number } | undefined;
			for (const run of bins[bin - first] ?? []) {
				const shared = Math.min(run.hi, at.hi) - Math.max(run.lo, at.lo);
				if (shared > -cellM && (!best || shared > best.shared)) best = { run, shared };
			}
			if (!best) break;
			at = best.run;
			found.push(at);
		}
		return found;
	};
	const before = follow(-1).reverse();
	const after = follow(1);
	const along = [...before, start.run, ...after];
	return {
		way,
		x: from.x,
		y: from.y,
		fromU: (start.bin - before.length) * cellM - au,
		stepM: cellM,
		lo: Float64Array.from(along, ({ lo }) => lo - av),
		hi: Float64Array.from(along, ({ hi }) => hi - av),
		from: before.length,
	};
}

/** The point of the map a place along and across a corridor stands at. */
export function pointOf(corridor: Corridor, u: number, v: number): { x: number; y: number } {
	const { ux, uy } = corridor.way;
	return { x: corridor.x + u * ux - v * uy, y: corridor.y + u * uy + v * ux };
}
