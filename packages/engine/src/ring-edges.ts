// The edges of a ring, looked up by place. A coast has edges by the hundred thousand, and a
// name's lookup asks only about those near its seed: whether a point is inside the ring, and
// where the ring's nearest edge is. A ring with many edges keeps them in a grid over its
// bounds, so each question reads the edges near the point instead of all of them, and gives
// what reading all of them would.
import type { Path64, Rect64 } from 'clipper2-ts';
import { distance } from './geometry';

/** The nearest point of a ring's edge to a point. */
export interface NearestOnRing {
	x: number;
	y: number;
	/** In whole coordinate units: nearness is compared rounded, so every browser picks alike. */
	distance: number;
}

/** What a lookup asks of a ring's edges. */
export interface RingEdges {
	contains(x: number, y: number): boolean;
	/** The nearest edge point no farther than `within`, and nearer than `nearerThan` if given. */
	nearest(x: number, y: number, within: number, nearerThan?: number): NearestOnRing | undefined;
	/** Visits each edge whose own bounds meet a box once, in the order of the ring. */
	eachMeeting(box: Rect64, visit: (a: Path64[number], b: Path64[number]) => void): void;
	/** Whether any edge's own bounds meet a box. */
	meets(box: Rect64): boolean;
}

/** Whether an edge's own bounds meet a box. */
function edgeMeets(a: Path64[number], b: Path64[number], box: Rect64): boolean {
	return (
		Math.max(a.x, b.x) >= box.left &&
		Math.min(a.x, b.x) <= box.right &&
		Math.max(a.y, b.y) >= box.top &&
		Math.min(a.y, b.y) <= box.bottom
	);
}

/** Each edge of a ring whose own bounds meet a box, by every edge of it. */
function eachMeetingOn(
	path: Path64,
	box: Rect64,
	visit: (a: Path64[number], b: Path64[number]) => void,
): void {
	let a = path[path.length - 1];
	for (const b of path) {
		if (a && edgeMeets(a, b, box)) visit(a, b);
		a = b;
	}
}

/** Whether any edge of a ring has bounds that meet a box, by every edge of it. */
function meetsOn(path: Path64, box: Rect64): boolean {
	let a = path[path.length - 1];
	for (const b of path) {
		if (a && edgeMeets(a, b, box)) return true;
		a = b;
	}
	return false;
}

export const EDGE_GRID = {
	/** A ring with fewer edges than this is read whole: a grid would cost more than it saves. */
	fromEdges: 64,
	/** The grid's cells are sized to hold about this many edges each. */
	edgesPerCell: 8,
} as const;

/** Whether the edge from `a` to `b` is crossed by the level line through a point, east of it. */
function crossesEastOf(a: Path64[number], b: Path64[number], x: number, y: number): boolean {
	return a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x;
}

/** Whether a point lies inside a ring, by every edge of it. */
export function contains(path: Path64, x: number, y: number): boolean {
	let inside = false;
	let a = path[path.length - 1];
	for (const b of path) {
		if (a && crossesEastOf(a, b, x, y)) inside = !inside;
		a = b;
	}
	return inside;
}

/**
 * The nearer of the nearest point found so far and the nearest point of one more edge. A
 * point counts when it lies no farther than `within` and nearer than `nearerThan`; of two
 * equally near, the one found first stays.
 */
function nearer(
	best: NearestOnRing | undefined,
	a: Path64[number],
	b: Path64[number],
	x: number,
	y: number,
	within: number,
	nearerThan: number | undefined,
): NearestOnRing | undefined {
	const alongX = b.x - a.x;
	const alongY = b.y - a.y;
	const lengthSquared = alongX * alongX + alongY * alongY;
	const t =
		lengthSquared > 0
			? Math.min(1, Math.max(0, ((x - a.x) * alongX + (y - a.y) * alongY) / lengthSquared))
			: 0;
	const onX = a.x + alongX * t;
	const onY = a.y + alongY * t;
	const away = Math.round(distance(x - onX, y - onY));
	const bar = best?.distance ?? nearerThan;
	if (away > within || (bar !== undefined && away >= bar)) return best;
	return { x: onX, y: onY, distance: away };
}

/** The nearest point of a ring's edge to a point, by every edge of it. */
export function nearestOn(
	path: Path64,
	x: number,
	y: number,
	within: number,
	nearerThan?: number,
): NearestOnRing | undefined {
	let best: NearestOnRing | undefined;
	let a = path[path.length - 1];
	for (const b of path) {
		if (a) best = nearer(best, a, b, x, y, within, nearerThan);
		a = b;
	}
	return best;
}

/**
 * A ring's edges in a grid over its bounds. Edge `i` runs to point `i` from the point before
 * it, and is listed in every cell its own bounds touch.
 */
class EdgeGrid implements RingEdges {
	readonly #path: Path64;
	readonly #left: number;
	readonly #top: number;
	/** The side of a cell, in coordinate units. */
	readonly #cell: number;
	readonly #columns: number;
	readonly #rows: number;
	/** Where each cell's edges start in `#edges`, and where the last cell's end. */
	readonly #starts: Int32Array;
	readonly #edges: Int32Array;

	constructor(path: Path64, bounds: Rect64) {
		this.#path = path;
		this.#left = bounds.left;
		this.#top = bounds.top;
		const width = Math.max(1, bounds.right - bounds.left);
		const height = Math.max(1, bounds.bottom - bounds.top);
		this.#cell = Math.max(1, Math.sqrt((width * height * EDGE_GRID.edgesPerCell) / path.length));
		this.#columns = Math.max(1, Math.ceil(width / this.#cell));
		this.#rows = Math.max(1, Math.ceil(height / this.#cell));
		const counts = new Int32Array(this.#columns * this.#rows + 1);
		this.#eachCellOfEdges((cell) => {
			counts[cell + 1] = (counts[cell + 1] ?? 0) + 1;
		});
		for (let cell = 0; cell + 1 < counts.length; cell++) {
			counts[cell + 1] = (counts[cell + 1] ?? 0) + (counts[cell] ?? 0);
		}
		this.#starts = counts;
		this.#edges = new Int32Array(counts[counts.length - 1] ?? 0);
		const next = counts.slice(0, -1);
		this.#eachCellOfEdges((cell, edge) => {
			const at = next[cell] ?? 0;
			this.#edges[at] = edge;
			next[cell] = at + 1;
		});
	}

	#columnOf(x: number): number {
		return Math.min(this.#columns - 1, Math.max(0, Math.floor((x - this.#left) / this.#cell)));
	}

	#rowOf(y: number): number {
		return Math.min(this.#rows - 1, Math.max(0, Math.floor((y - this.#top) / this.#cell)));
	}

	/** The point an edge starts from: the one before the point it runs to. */
	#from(edge: number): Path64[number] | undefined {
		return this.#path[edge === 0 ? this.#path.length - 1 : edge - 1];
	}

	#eachCellOfEdges(visit: (cell: number, edge: number) => void): void {
		for (let edge = 0; edge < this.#path.length; edge++) {
			const a = this.#from(edge);
			const b = this.#path[edge];
			if (!a || !b) continue;
			const lastColumn = this.#columnOf(Math.max(a.x, b.x));
			const lastRow = this.#rowOf(Math.max(a.y, b.y));
			for (let row = this.#rowOf(Math.min(a.y, b.y)); row <= lastRow; row++) {
				for (let column = this.#columnOf(Math.min(a.x, b.x)); column <= lastColumn; column++) {
					visit(row * this.#columns + column, edge);
				}
			}
		}
	}

	contains(x: number, y: number): boolean {
		// Every edge the level line through the point crosses lies in the point's row of cells.
		const row = this.#rowOf(y);
		const start = this.#columnOf(x);
		let inside = false;
		for (let column = start; column < this.#columns; column++) {
			const cell = row * this.#columns + column;
			for (let k = this.#starts[cell] ?? 0; k < (this.#starts[cell + 1] ?? 0); k++) {
				const edge = this.#edges[k] ?? 0;
				const a = this.#from(edge);
				const b = this.#path[edge];
				if (!a || !b) continue;
				// An edge lying across several cells of the row is read in the first of them.
				if (Math.max(start, this.#columnOf(Math.min(a.x, b.x))) !== column) continue;
				if (crossesEastOf(a, b, x, y)) inside = !inside;
			}
		}
		return inside;
	}

	eachMeeting(box: Rect64, visit: (a: Path64[number], b: Path64[number]) => void): void {
		const fromColumn = this.#columnOf(box.left);
		const toColumn = this.#columnOf(box.right);
		const fromRow = this.#rowOf(box.top);
		const toRow = this.#rowOf(box.bottom);
		const met: number[] = [];
		for (let row = fromRow; row <= toRow; row++) {
			for (let column = fromColumn; column <= toColumn; column++) {
				const cell = row * this.#columns + column;
				for (let k = this.#starts[cell] ?? 0; k < (this.#starts[cell + 1] ?? 0); k++) {
					const edge = this.#edges[k] ?? 0;
					const a = this.#from(edge);
					const b = this.#path[edge];
					if (!a || !b || !edgeMeets(a, b, box)) continue;
					// An edge listed in several cells of the box is taken in the first of them.
					const firstRow = Math.max(fromRow, this.#rowOf(Math.min(a.y, b.y)));
					const firstColumn = Math.max(fromColumn, this.#columnOf(Math.min(a.x, b.x)));
					if (row === firstRow && column === firstColumn) met.push(edge);
				}
			}
		}
		met.sort((p, q) => p - q);
		for (const edge of met) {
			const a = this.#from(edge);
			const b = this.#path[edge];
			if (a && b) visit(a, b);
		}
	}

	meets(box: Rect64): boolean {
		const toColumn = this.#columnOf(box.right);
		const toRow = this.#rowOf(box.bottom);
		for (let row = this.#rowOf(box.top); row <= toRow; row++) {
			for (let column = this.#columnOf(box.left); column <= toColumn; column++) {
				const cell = row * this.#columns + column;
				for (let k = this.#starts[cell] ?? 0; k < (this.#starts[cell + 1] ?? 0); k++) {
					const edge = this.#edges[k] ?? 0;
					const a = this.#from(edge);
					const b = this.#path[edge];
					if (a && b && edgeMeets(a, b, box)) return true;
				}
			}
		}
		return false;
	}

	nearest(x: number, y: number, within: number, nearerThan?: number): NearestOnRing | undefined {
		const column = this.#columnOf(x);
		const row = this.#rowOf(y);
		const farthest = Math.max(this.#columns, this.#rows);
		let best: NearestOnRing | undefined;
		// Cells in squares around the point's own, each square one cell farther out: every
		// edge in a square lies at least one cell less than that many from the point.
		for (let ring = 0; ring <= farthest; ring++) {
			const reach = Math.min(best?.distance ?? nearerThan ?? within, within);
			if ((ring - 1) * this.#cell > reach) break;
			const visit = (cellColumn: number, cellRow: number) => {
				if (cellColumn < 0 || cellRow < 0 || cellColumn >= this.#columns || cellRow >= this.#rows) {
					return;
				}
				const cell = cellRow * this.#columns + cellColumn;
				for (let k = this.#starts[cell] ?? 0; k < (this.#starts[cell + 1] ?? 0); k++) {
					const edge = this.#edges[k] ?? 0;
					const a = this.#from(edge);
					const b = this.#path[edge];
					if (!a || !b) continue;
					best = nearer(best, a, b, x, y, within, nearerThan);
				}
			};
			if (ring === 0) {
				visit(column, row);
				continue;
			}
			for (let across = -ring; across <= ring; across++) {
				visit(column + across, row - ring);
				visit(column + across, row + ring);
			}
			for (let down = -ring + 1; down < ring; down++) {
				visit(column - ring, row + down);
				visit(column + ring, row + down);
			}
		}
		return best;
	}
}

/** A ring's edges for looking up by place: in a grid when there are many, else read whole. */
export function ringEdges(path: Path64, bounds: Rect64): RingEdges {
	if (path.length >= EDGE_GRID.fromEdges) return new EdgeGrid(path, bounds);
	return {
		contains: (x, y) => contains(path, x, y),
		nearest: (x, y, within, nearerThan) => nearestOn(path, x, y, within, nearerThan),
		eachMeeting: (box, visit) => eachMeetingOn(path, box, visit),
		meets: (box) => meetsOn(path, box),
	};
}
