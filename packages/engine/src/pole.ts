// The point of an area that lies farthest from its edge: its pole of inaccessibility, where a
// name has the most room. Found by the search polylabel made known: the area's bounds are
// covered with square cells, and whichever cell could still hold a point farther inside than
// the best found is cut in four, until none could by more than the precision asked for.
//
// A cell is measured against the edges near enough to matter to it, handed down from the cell
// it was cut from, and told inside from outside by the edges in its own row: what measuring it
// against every edge would give, to the last bit.
//
// Only + - * / and sqrt are used, and cells are taken in a fixed order, so every browser
// finds the same point.
import type { Path64, Paths64 } from 'clipper2-ts';

export interface Pole {
	x: number;
	y: number;
	/** How far the point lies from the nearest edge: the room a name has there. */
	room: number;
}

/** A square of the search: its middle, half its side, and how far inside the area its middle lies. */
interface Cell {
	x: number;
	y: number;
	half: number;
	inside: number;
	/** The farthest inside any point of the cell could lie. */
	most: number;
	/**
	 * The edges its middle was measured against: the nearest edge to any point of the square it
	 * was cut from is among them. Every edge where none is given.
	 */
	near: Int32Array | undefined;
}

/** A square's corner lies this many half sides from its middle. */
const CORNER_OF_HALF = Math.SQRT2;
/** Coordinates are whole units: a point is never looked for more finely than this. */
const FINEST_PRECISION = 1;
const QUARTERS = [
	[-1, -1],
	[1, -1],
	[-1, 1],
	[1, 1],
] as const;
/**
 * Edges are handed down when they lie within reach of a cell, and this much farther: rounding
 * moves a distance by far less than one coordinate unit, so no edge that matters is left out.
 */
const REACH_SLACK = 1;
/** The rows edges are sorted into are sized to hold about this many edges each, and are no more than this many. */
const EDGES_PER_ROW = 8;
const MOST_ROWS = 1024;

function squaredDistance(
	x: number,
	y: number,
	ax: number,
	ay: number,
	bx: number,
	by: number,
): number {
	const alongX = bx - ax;
	const alongY = by - ay;
	const lengthSquared = alongX * alongX + alongY * alongY;
	const t =
		lengthSquared > 0
			? Math.min(1, Math.max(0, ((x - ax) * alongX + (y - ay) * alongY) / lengthSquared))
			: 0;
	const dx = x - (ax + alongX * t);
	const dy = y - (ay + alongY * t);
	return dx * dx + dy * dy;
}

/** Whether the edge from a to b is crossed by the level line through a point, east of it. */
function crossesEastOf(
	x: number,
	y: number,
	ax: number,
	ay: number,
	bx: number,
	by: number,
): boolean {
	return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax;
}

/**
 * How far a point lies from the nearest edge of an outline: positive inside it, negative
 * outside. Inside is told by crossings of every ring, so holes and islands in them count.
 */
export function insideBy(outline: Paths64, x: number, y: number): number {
	let inside = false;
	let nearest = Number.POSITIVE_INFINITY;
	for (const ring of outline) {
		let a = ring[ring.length - 1];
		for (const b of ring) {
			if (a) {
				if (crossesEastOf(x, y, a.x, a.y, b.x, b.y)) inside = !inside;
				nearest = Math.min(nearest, squaredDistance(x, y, a.x, a.y, b.x, b.y));
			}
			a = b;
		}
	}
	const away = Math.sqrt(nearest);
	return inside ? away : -away;
}

/**
 * An outline's edges as the search reads them: their ends side by side, and each listed in
 * every row of the outline's height that it reaches into, so the edges a level line can cross
 * are those of one row.
 */
class Edges {
	readonly count: number;
	readonly #ax: Float64Array;
	readonly #ay: Float64Array;
	readonly #bx: Float64Array;
	readonly #by: Float64Array;
	readonly #top: number;
	readonly #rowHeight: number;
	readonly #rows: number;
	/** Where each row's edges start in `#byRow`, and where the last row's end. */
	readonly #starts: Int32Array;
	readonly #byRow: Int32Array;

	constructor(outline: Paths64, top: number, bottom: number) {
		this.count = outline.reduce((sum, ring) => sum + ring.length, 0);
		this.#ax = new Float64Array(this.count);
		this.#ay = new Float64Array(this.count);
		this.#bx = new Float64Array(this.count);
		this.#by = new Float64Array(this.count);
		let edge = 0;
		for (const ring of outline) {
			let a: Path64[number] | undefined = ring[ring.length - 1];
			for (const b of ring) {
				if (a) {
					this.#ax[edge] = a.x;
					this.#ay[edge] = a.y;
					this.#bx[edge] = b.x;
					this.#by[edge] = b.y;
					edge += 1;
				}
				a = b;
			}
		}
		this.#top = top;
		this.#rows = Math.min(MOST_ROWS, Math.max(1, Math.ceil(this.count / EDGES_PER_ROW)));
		this.#rowHeight = Math.max(1, (bottom - top) / this.#rows);
		const starts = new Int32Array(this.#rows + 1);
		for (let e = 0; e < this.count; e++) {
			const last = this.#rowOf(Math.max(this.#ay[e] ?? 0, this.#by[e] ?? 0));
			for (
				let row = this.#rowOf(Math.min(this.#ay[e] ?? 0, this.#by[e] ?? 0));
				row <= last;
				row++
			) {
				starts[row + 1] = (starts[row + 1] ?? 0) + 1;
			}
		}
		for (let row = 0; row < this.#rows; row++) {
			starts[row + 1] = (starts[row + 1] ?? 0) + (starts[row] ?? 0);
		}
		this.#starts = starts;
		this.#byRow = new Int32Array(starts[this.#rows] ?? 0);
		const next = starts.slice(0, this.#rows);
		for (let e = 0; e < this.count; e++) {
			const last = this.#rowOf(Math.max(this.#ay[e] ?? 0, this.#by[e] ?? 0));
			for (
				let row = this.#rowOf(Math.min(this.#ay[e] ?? 0, this.#by[e] ?? 0));
				row <= last;
				row++
			) {
				const at = next[row] ?? 0;
				this.#byRow[at] = e;
				next[row] = at + 1;
			}
		}
	}

	#rowOf(y: number): number {
		return Math.min(this.#rows - 1, Math.max(0, Math.floor((y - this.#top) / this.#rowHeight)));
	}

	/** Whether a point lies inside the outline: every edge its level line crosses is in its row. */
	contains(x: number, y: number): boolean {
		const row = this.#rowOf(y);
		const end = this.#starts[row + 1] ?? 0;
		let inside = false;
		for (let k = this.#starts[row] ?? 0; k < end; k++) {
			const e = this.#byRow[k] ?? 0;
			if (
				crossesEastOf(x, y, this.#ax[e] ?? 0, this.#ay[e] ?? 0, this.#bx[e] ?? 0, this.#by[e] ?? 0)
			) {
				inside = !inside;
			}
		}
		return inside;
	}

	#squared(e: number, x: number, y: number): number {
		return squaredDistance(
			x,
			y,
			this.#ax[e] ?? 0,
			this.#ay[e] ?? 0,
			this.#bx[e] ?? 0,
			this.#by[e] ?? 0,
		);
	}

	/** The square of how far a point lies from the nearest of the edges given, or of them all. */
	nearestSquared(x: number, y: number, among: Int32Array | undefined): number {
		let nearest = Number.POSITIVE_INFINITY;
		if (among) {
			for (let k = 0; k < among.length; k++) {
				const squared = this.#squared(among[k] ?? 0, x, y);
				if (squared < nearest) nearest = squared;
			}
		} else {
			for (let e = 0; e < this.count; e++) {
				const squared = this.#squared(e, x, y);
				if (squared < nearest) nearest = squared;
			}
		}
		return nearest;
	}

	/** Those of the edges given, or of them all, that lie within `reach` of a point. */
	within(x: number, y: number, reach: number, among: Int32Array | undefined): Int32Array {
		const reachSquared = reach * reach;
		const kept = new Int32Array(among ? among.length : this.count);
		let count = 0;
		if (among) {
			for (let k = 0; k < among.length; k++) {
				const e = among[k] ?? 0;
				if (this.#squared(e, x, y) <= reachSquared) kept[count++] = e;
			}
		} else {
			for (let e = 0; e < this.count; e++) {
				if (this.#squared(e, x, y) <= reachSquared) kept[count++] = e;
			}
		}
		return kept.subarray(0, count);
	}
}

function cellAt(
	edges: Edges,
	x: number,
	y: number,
	half: number,
	near: Int32Array | undefined,
): Cell {
	const away = Math.sqrt(edges.nearestSquared(x, y, near));
	const inside = edges.contains(x, y) ? away : -away;
	return { x, y, half, inside, most: inside + half * CORNER_OF_HALF, near };
}

/**
 * The edges that can be nearest to a point of a cell, among those its middle was measured
 * against. A point of the cell lies no farther from its middle than the cell's corner, so its
 * nearest edge lies no farther from that point than the corner and the middle's own nearest
 * edge together, and from the middle no farther than that and the corner again.
 */
function nearCell(edges: Edges, { x, y, half, inside, near }: Cell): Int32Array {
	const corner = half * CORNER_OF_HALF;
	return edges.within(x, y, Math.abs(inside) + corner + corner + REACH_SLACK, near);
}

/** Cells waiting to be looked into, the most promising first; of equals, the first put in. */
class Waiting {
	readonly #cells: { cell: Cell; order: number }[] = [];
	#put = 0;

	get size(): number {
		return this.#cells.length;
	}

	#before(a: number, b: number): boolean {
		const one = this.#cells[a];
		const other = this.#cells[b];
		if (!one || !other) return false;
		return one.cell.most > other.cell.most
			? true
			: one.cell.most === other.cell.most && one.order < other.order;
	}

	#swap(a: number, b: number): void {
		const one = this.#cells[a];
		const other = this.#cells[b];
		if (!one || !other) return;
		this.#cells[a] = other;
		this.#cells[b] = one;
	}

	put(cell: Cell): void {
		this.#cells.push({ cell, order: this.#put });
		this.#put += 1;
		let at = this.#cells.length - 1;
		while (at > 0) {
			const parent = (at - 1) >> 1;
			if (!this.#before(at, parent)) break;
			this.#swap(at, parent);
			at = parent;
		}
	}

	take(): Cell | undefined {
		const [first] = this.#cells;
		const last = this.#cells.pop();
		if (!first || !last) return undefined;
		if (this.#cells.length === 0) return first.cell;
		this.#cells[0] = last;
		let at = 0;
		for (;;) {
			const left = at * 2 + 1;
			const right = left + 1;
			let best = at;
			if (left < this.#cells.length && this.#before(left, best)) best = left;
			if (right < this.#cells.length && this.#before(right, best)) best = right;
			if (best === at) break;
			this.#swap(at, best);
			at = best;
		}
		return first.cell;
	}
}

/**
 * The point of an outline farthest from its edge, to within `precision` of the farthest there
 * is, in the outline's own units. An outline that encloses nothing has none.
 */
export function poleOf(outline: Paths64, precision: number): Pole | undefined {
	let left = Number.POSITIVE_INFINITY;
	let top = Number.POSITIVE_INFINITY;
	let right = Number.NEGATIVE_INFINITY;
	let bottom = Number.NEGATIVE_INFINITY;
	for (const ring of outline) {
		for (const { x, y } of ring) {
			left = Math.min(left, x);
			right = Math.max(right, x);
			top = Math.min(top, y);
			bottom = Math.max(bottom, y);
		}
	}
	const side = Math.min(right - left, bottom - top);
	if (!(side > 0)) return undefined;
	const edges = new Edges(outline, top, bottom);
	const within = Math.max(precision, FINEST_PRECISION);
	const half = side / 2;
	const waiting = new Waiting();
	for (let x = left; x < right; x += side) {
		for (let y = top; y < bottom; y += side) {
			waiting.put(cellAt(edges, x + half, y + half, half, undefined));
		}
	}
	let best = cellAt(edges, (left + right) / 2, (top + bottom) / 2, 0, undefined);
	for (let cell = waiting.take(); cell; cell = waiting.take()) {
		if (cell.inside > best.inside) best = cell;
		// The most promising cell is first: once it cannot do better, none can.
		if (cell.most - best.inside <= within) break;
		const quarter = cell.half / 2;
		const near = nearCell(edges, cell);
		for (const [dx, dy] of QUARTERS) {
			waiting.put(cellAt(edges, cell.x + dx * quarter, cell.y + dy * quarter, quarter, near));
		}
	}
	return best.inside > 0 ? { x: best.x, y: best.y, room: best.inside } : undefined;
}
