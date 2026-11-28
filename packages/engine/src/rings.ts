// The rings of an outline, indexed for the questions asked of them again and again: which
// region of the outline a point lies in, and where its nearest edge is. Outlines never change,
// so each is indexed once, for as long as it is held.
import { area, getBounds, type Path64, type Paths64, type Rect64 } from 'clipper2-ts';
import { type RingEdges, ringEdges } from './ring-edges';

/** A ring of an outline, with what is asked of it again and again. */
export interface IndexedRing {
	path: Path64;
	bounds: Rect64;
	/** The area it encloses. */
	size: number;
	hole: boolean;
	/** Its edges, for looking up by place, once asked for. */
	edges?: RingEdges;
	/** The rings standing directly inside it, once asked for. */
	within?: IndexedRing[];
	/** The ring with its points thinned, as last asked for. */
	thin?: { stepUnits: number; path: Path64 };
}

/** The rings of each outline, smallest first: outlines never change, so each is indexed once. */
const indexes = new WeakMap<Paths64, IndexedRing[]>();

export function ringsOf(outline: Paths64): IndexedRing[] {
	let rings = indexes.get(outline);
	if (!rings) {
		rings = outline
			.map((path) => {
				const signed = area(path);
				return { path, bounds: getBounds(path), size: Math.abs(signed), hole: signed < 0 };
			})
			.sort((a, b) => a.size - b.size);
		indexes.set(outline, rings);
	}
	return rings;
}

export function edgesOf(ring: IndexedRing): RingEdges {
	ring.edges ??= ringEdges(ring.path, ring.bounds);
	return ring.edges;
}

export function inBounds(
	{ left, top, right, bottom }: Rect64,
	x: number,
	y: number,
	by = 0,
): boolean {
	return x >= left - by && x <= right + by && y >= top - by && y <= bottom + by;
}

/**
 * The smallest ring around a point: the point lies in the outline when that ring is no hole.
 * Rings of one outline never cross, so the smallest decides.
 */
export function innermost(
	rings: readonly IndexedRing[],
	x: number,
	y: number,
	largerThan?: IndexedRing,
): IndexedRing | undefined {
	for (const ring of rings) {
		if (largerThan && (ring === largerThan || ring.size <= largerThan.size)) continue;
		if (inBounds(ring.bounds, x, y) && edgesOf(ring).contains(x, y)) return ring;
	}
	return undefined;
}

/** The region of an outline a point lies in: the ring that bounds it from outside. */
export function regionAt(outline: Paths64, x: number, y: number): IndexedRing | undefined {
	const ring = innermost(ringsOf(outline), x, y);
	return ring && !ring.hole ? ring : undefined;
}

export interface Nearest {
	ring: IndexedRing;
	x: number;
	y: number;
	/** In whole coordinate units: nearness is compared rounded, so every browser picks alike. */
	distance: number;
}

/**
 * The nearest point of any ring's edge to a point, among those within a distance; equally
 * near, the first found stays. `nearerThan` asks only for one nearer than something already
 * found elsewhere.
 */
export function nearestEdge(
	rings: readonly IndexedRing[],
	x: number,
	y: number,
	within: number,
	nearerThan?: number,
): Nearest | undefined {
	let best: Nearest | undefined;
	for (const ring of rings) {
		const bar = best?.distance ?? nearerThan;
		if (!inBounds(ring.bounds, x, y, Math.min(within, bar ?? within))) continue;
		const nearest = edgesOf(ring).nearest(x, y, within, bar);
		if (nearest) best = { ring, ...nearest };
	}
	return best;
}
