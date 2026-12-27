// The way the view takes to somewhere else on the map (PLAN D163): out a little where it is far, across,
// and in again. It is the path of van Wijk and Nuij ("Smooth and efficient zooming and panning", 2003),
// along which the map seems to move at an even speed however far it goes.
import { OVERVIEW_BELOW_MAGNIFICATION } from './config';
import type { View } from './view';

/**
 * How far the view backs out on a long way, squared: at 0 it slides across at the magnification it has.
 * The paper's test subjects preferred 2, which is for maps with no edges. The far side of a world is
 * only a few screens away, so half of that is enough to see where the view is going.
 */
const ARC = 1;
/** An arc flatter than this looks like a straight line, and the path cannot be worked out for none at all. */
const FLATTEST_ARC = 1e-3;
/** Two views nearer each other than this share of the canvas's width have the same middle. */
const SAME_MIDDLE_SHARE = 1e-6;
/** A flight that seems this long, or longer, takes the longest time a flight may. */
const LONGEST = 2;
/** The shortest takes this share of that time, or it would be over before it could be followed. */
const SHORTEST_SHARE = 0.35;

export interface Flight {
	/**
	 * How long the way seems: about 1 for a pan as wide as the canvas, and for a zoom to 2.7 times as
	 * close.
	 */
	length: number;
	/** The view a share of the way along. */
	at(share: number): View;
}

/** How much of the longest flight's time a flight takes, by how long it seems. */
export function shareOfLongest({ length }: Flight): number {
	return length === 0 ? 0 : Math.min(1, Math.max(SHORTEST_SHARE, length / LONGEST));
}

/**
 * The way from one view to another. `acrossM` is how much of the world the canvas shows from side to side
 * at a magnification of 1. The view never backs out so far that the map changes to its overview and back
 * on the way.
 */
export function flightBetween(from: View, to: View, acrossM: number): Flight {
	const [wide0, wide1] = [acrossM / from.magnification, acrossM / to.magnification];
	const [dx, dy] = [to.centerX - from.centerX, to.centerY - from.centerY];
	const awayM = Math.hypot(dx, dy);
	const along = (share: number, wide: number): View => ({
		centerX: from.centerX + dx * share,
		centerY: from.centerY + dy * share,
		magnification: acrossM / wide,
	});
	if (awayM < Math.min(wide0, wide1) * SAME_MIDDLE_SHARE) {
		const zoom = Math.log(wide1 / wide0);
		return {
			length: Math.abs(zoom),
			at: (share) => along(share, wide0 * Math.exp(zoom * share)),
		};
	}
	const widest =
		acrossM / Math.min(from.magnification, to.magnification, OVERVIEW_BELOW_MAGNIFICATION);
	// The arc that peaks at the widest the view may be on the way.
	const highest =
		(Math.sqrt(widest ** 2 - wide0 ** 2) + Math.sqrt(widest ** 2 - wide1 ** 2)) / awayM;
	const arc = Math.max(FLATTEST_ARC, Math.min(ARC, highest));
	const rise = arc * awayM;
	const start = -Math.asinh((wide1 ** 2 - wide0 ** 2 + rise ** 2) / (2 * wide0 * rise));
	const end = -Math.asinh((wide1 ** 2 - wide0 ** 2 - rise ** 2) / (2 * wide1 * rise));
	const length = end - start;
	return {
		length,
		at: (share) => {
			const here = start + length * share;
			const crossed = (wide0 / rise) * (Math.cosh(start) * Math.tanh(here) - Math.sinh(start));
			return along(crossed, (wide0 * Math.cosh(start)) / Math.cosh(here));
		},
	};
}
