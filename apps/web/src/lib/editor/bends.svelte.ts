// A road's bends dragged (PLAN D10): points its way must pass. With a road selected, a press on
// its line that travels puts a bend there; a bend's handle is dragged to move it, or moved by the
// arrow keys, and Delete takes it off. Each change is one undo step, made when the bend is let
// go; while it is dragged its handle follows the pointer, and the road follows once it is let go.
// A bend is put on without a drag too (WCAG 2.2, 2.5.7), by the button in the road's bar: on the
// road's own line, where the arrow keys then move it.
import { MAX_ROUTE_BENDS, type Session, setRouteBends } from '@map/doc';
import type { RouteFeature } from '@map/engine';
import type { Point } from './view';

/** A road's way as the map draws it: its stretches in sight, in order, each as points on the ground. */
export type DrawnWay = readonly (readonly Point[])[];

/** What of the editor bends are read and changed through. */
export interface BendHost {
	readonly session: Session;
	readonly canEdit: boolean;
	/** The selected road, whose bends these are. */
	readonly selectedRoute: RouteFeature | undefined;
	readonly selectedWay: DrawnWay;
}

/** A bend being dragged: which of the road's (none for a new one), and where it would stand if let go now. */
interface Dragged {
	routeId: string;
	index: number | undefined;
	at: Point;
}

/** The points of a road's bends, in order. */
function pointsOf(vias: Float64Array | undefined): Point[] {
	const points: Point[] = [];
	for (let k = 0; k + 1 < (vias?.length ?? 0); k += 2) {
		points.push({ x: vias?.[k] ?? 0, y: vias?.[k + 1] ?? 0 });
	}
	return points;
}

/** Each piece of a way between two points next to each other. What is out of sight between two stretches is none. */
function* piecesOf(way: DrawnWay): Generator<{ a: Point; b: Point; length: number }> {
	for (const stretch of way) {
		for (let k = 0; k + 1 < stretch.length; k++) {
			const a = stretch[k] as Point;
			const b = stretch[k + 1] as Point;
			yield { a, b, length: Math.hypot(b.x - a.x, b.y - a.y) };
		}
	}
}

/** How far along a way a point lies, by the nearest point of it. */
export function alongWay(way: DrawnWay, at: Point): number {
	let best = Number.POSITIVE_INFINITY;
	let along = 0;
	let walked = 0;
	for (const { a, b, length } of piecesOf(way)) {
		const dx = b.x - a.x;
		const dy = b.y - a.y;
		const t =
			length > 0
				? Math.min(1, Math.max(0, ((at.x - a.x) * dx + (at.y - a.y) * dy) / length ** 2))
				: 0;
		const away = Math.hypot(a.x + dx * t - at.x, a.y + dy * t - at.y);
		if (away < best) {
			best = away;
			along = walked + length * t;
		}
		walked += length;
	}
	return along;
}

/** How long a way is, where it is in sight. */
function lengthOf(way: DrawnWay): number {
	let total = 0;
	for (const { length } of piecesOf(way)) total += length;
	return total;
}

/** The point of a way a distance along it. */
function pointAlong(way: DrawnWay, along: number): Point | undefined {
	let walked = 0;
	for (const { a, b, length } of piecesOf(way)) {
		if (length > 0 && walked + length >= along) {
			const t = Math.max(0, along - walked) / length;
			return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
		}
		walked += length;
	}
	return way.at(-1)?.at(-1);
}

/**
 * Where a bend put on a road without pointing goes: the middle of the longest stretch of its
 * way that has no bend, always a point the map draws.
 */
export function roomiestOnWay(way: DrawnWay, bends: readonly Point[]): Point | undefined {
	const stops = [
		0,
		...bends.map((bend) => alongWay(way, bend)).sort((a, b) => a - b),
		lengthOf(way),
	];
	let from = 0;
	let longest = 0;
	for (let k = 0; k + 1 < stops.length; k++) {
		const stretch = (stops[k + 1] ?? 0) - (stops[k] ?? 0);
		if (stretch > longest) {
			longest = stretch;
			from = stops[k] ?? 0;
		}
	}
	return longest > 0 ? pointAlong(way, from + longest / 2) : undefined;
}

/** Where along a road a new bend goes among those it has: after every one that lies before it on its way. */
export function bendIndex(way: DrawnWay, bends: readonly Point[], at: Point): number {
	const here = alongWay(way, at);
	return bends.filter((bend) => alongWay(way, bend) < here).length;
}

export class BendEditing {
	/** The bend being dragged, while one is. */
	dragged = $state.raw<Dragged>();
	/** The bend just put on by the bar's button: its handle takes the keyboard once it is drawn. */
	added = $state<number>();

	readonly #host: BendHost;

	constructor(host: BendHost) {
		this.#host = host;
	}

	/** The selected road's bends on the ground, in order: the one being dragged where it would stand. */
	get bends(): Point[] {
		const route = this.#host.selectedRoute;
		if (!route) return [];
		const bends = pointsOf(route.vias);
		const dragged = this.dragged;
		if (dragged?.routeId !== route.id) return bends;
		if (dragged.index === undefined) {
			bends.splice(bendIndex(this.#host.selectedWay, bends, dragged.at), 0, dragged.at);
		} else bends[dragged.index] = dragged.at;
		return bends;
	}

	/** Whether another bend may be put on the selected road. */
	get roomForMore(): boolean {
		return pointsOf(this.#host.selectedRoute?.vias).length < MAX_ROUTE_BENDS;
	}

	/** Takes up a bend of the selected road to drag it, or a new one at a point of its line. */
	start(index: number | undefined, at: Point): void {
		const route = this.#host.selectedRoute;
		if (!route || !this.#host.canEdit || (index === undefined && !this.roomForMore)) return;
		this.dragged = { routeId: route.id, index, at };
	}

	drag(at: Point): void {
		if (this.dragged) this.dragged = { ...this.dragged, at };
	}

	/** Lets go of the bend being dragged there: one undo step. */
	drop(at: Point): void {
		if (!this.dragged) return;
		this.drag(at);
		const bends = this.bends;
		this.dragged = undefined;
		this.#set(bends);
	}

	cancel(): void {
		this.dragged = undefined;
	}

	/**
	 * Puts a bend on the selected road without a drag, in the middle of its longest stretch that
	 * has none: one undo step. The road runs as it did until the bend is moved.
	 */
	add(): void {
		const route = this.#host.selectedRoute;
		if (!route || !this.#host.canEdit || !this.roomForMore) return;
		const way = this.#host.selectedWay;
		const bends = pointsOf(route.vias);
		const at = roomiestOnWay(way, bends);
		if (!at) return;
		const index = bendIndex(way, bends, at);
		bends.splice(index, 0, at);
		this.#set(bends);
		this.added = index;
	}

	/** Moves one of the selected road's bends to a point of the ground: one undo step. */
	move(index: number, at: Point): void {
		const bends = pointsOf(this.#host.selectedRoute?.vias);
		if (index < 0 || index >= bends.length) return;
		bends[index] = at;
		this.#set(bends);
	}

	/** Takes one of the selected road's bends off: one undo step. */
	remove(index: number): void {
		const bends = pointsOf(this.#host.selectedRoute?.vias);
		if (index < 0 || index >= bends.length) return;
		bends.splice(index, 1);
		this.#set(bends);
	}

	#set(bends: readonly Point[]): void {
		const route = this.#host.selectedRoute;
		if (!route || !this.#host.canEdit) return;
		setRouteBends(this.#host.session, {
			featureId: route.id,
			vias: Float64Array.from(bends.flatMap(({ x, y }) => [x, y])),
		});
	}
}
