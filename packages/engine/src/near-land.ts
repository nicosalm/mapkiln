// The land inside a box. A small shape is cut by the coast near it, not by the whole coast: on a
// large continent the coast is one ring of tens of thousands of points. Edges are looked up by
// place (`ring-edges.ts`), so a box with no coast in it is answered without reading the coast.
import { type Path64, type Paths64, type Rect64, rectClip } from 'clipper2-ts';
import { overlaps } from './areas';
import { edgesOf, innermost, ringsOf } from './rings';

/**
 * The coast is cut to a box grown by this many units on every side. The sides of that cut then
 * never lie along the edge of a shape that fills the box.
 */
const CUT_MARGIN_UNITS = 1;

function grown({ left, top, right, bottom }: Rect64): Rect64 {
	return {
		left: left - CUT_MARGIN_UNITS,
		top: top - CUT_MARGIN_UNITS,
		right: right + CUT_MARGIN_UNITS,
		bottom: bottom + CUT_MARGIN_UNITS,
	};
}

/** A box as an outer ring. */
function ringRound({ left, top, right, bottom }: Rect64): Path64 {
	return [
		{ x: left, y: top },
		{ x: right, y: top },
		{ x: right, y: bottom },
		{ x: left, y: bottom },
	];
}

/**
 * Whether land fills a box (true) or leaves it empty (false). Undefined where a coast runs
 * through the box or close by it.
 */
export function landFills(land: Paths64, box: Rect64): boolean | undefined {
	const rings = ringsOf(land);
	const coastal = rings.some((ring) => overlaps(ring.bounds, box) && edgesOf(ring).meets(box));
	if (coastal) return undefined;
	const around = innermost(rings, box.left, box.top);
	return around !== undefined && !around.hole;
}

/** The land in a box, cut to just outside the box's sides. */
export function landIn(land: Paths64, box: Rect64): Paths64 {
	const fills = landFills(land, box);
	if (fills !== undefined) return fills ? [ringRound(grown(box))] : [];
	const near = ringsOf(land).filter(({ bounds }) => overlaps(bounds, box));
	return rectClip(
		grown(box),
		near.map(({ path }) => path),
	);
}
