// The point of an area that lies farthest from its edge: its pole of inaccessibility, where a
// name has the most room. Found by the search polylabel made known: the area's bounds are
// covered with square cells, and whichever cell could still hold a point farther inside than
// the best found is cut in four, until none could by more than the precision asked for.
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

function squaredDistanceToEdge(x: number, y: number, a: Path64[number], b: Path64[number]): number {
	const alongX = b.x - a.x;
	const alongY = b.y - a.y;
	const lengthSquared = alongX * alongX + alongY * alongY;
	const t =
		lengthSquared > 0
			? Math.min(1, Math.max(0, ((x - a.x) * alongX + (y - a.y) * alongY) / lengthSquared))
			: 0;
	const dx = x - (a.x + alongX * t);
	const dy = y - (a.y + alongY * t);
	return dx * dx + dy * dy;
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
				if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) {
					inside = !inside;
				}
				nearest = Math.min(nearest, squaredDistanceToEdge(x, y, a, b));
			}
			a = b;
		}
	}
	const away = Math.sqrt(nearest);
	return inside ? away : -away;
}

function cellAt(outline: Paths64, x: number, y: number, half: number): Cell {
	const inside = insideBy(outline, x, y);
	return { x, y, half, inside, most: inside + half * CORNER_OF_HALF };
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
	const within = Math.max(precision, FINEST_PRECISION);
	const half = side / 2;
	const waiting = new Waiting();
	for (let x = left; x < right; x += side) {
		for (let y = top; y < bottom; y += side) waiting.put(cellAt(outline, x + half, y + half, half));
	}
	let best = cellAt(outline, (left + right) / 2, (top + bottom) / 2, 0);
	for (let cell = waiting.take(); cell; cell = waiting.take()) {
		if (cell.inside > best.inside) best = cell;
		// The most promising cell is first: once it cannot do better, none can.
		if (cell.most - best.inside <= within) break;
		const quarter = cell.half / 2;
		for (const [dx, dy] of QUARTERS) {
			waiting.put(cellAt(outline, cell.x + dx * quarter, cell.y + dy * quarter, quarter));
		}
	}
	return best.inside > 0 ? { x: best.x, y: best.y, room: best.inside } : undefined;
}
