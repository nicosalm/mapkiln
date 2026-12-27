// How the map frames a thing it is taken to (PLAN D163), by finding its name for one: all of the thing in
// view, together with the names nearest to it, and no closer than its own name reads comfortably. A
// realm, a range or a river fills the canvas. A pond or a village is shown among what lies round it, a
// village closer than a capital, whose name is set larger.
import { MM_PER_PT } from '@map/engine';
import type { Bounds } from '@map/scene';
import { METERS_PER_MM } from './config';
import {
	centeredView,
	clampMagnification,
	clearOf,
	fitPixelsPerMeter,
	homeMagnification,
	type Point,
	type View,
	type Viewport,
	viewAbout,
} from './view';

const METERS_PER_PT = METERS_PER_MM * MM_PER_PT;

export const FRAMING = {
	/** The most of the canvas's width or height that a thing takes up, clear of the tools round its edges. */
	share: 0.76,
	/** A place is no closer than sets its name in type of this size on screen: a heading's. */
	namePx: 23,
	/** The name size that sets how close a small lake or island is shown, in points: a village's. */
	areaNamePt: 6.5,
	/** This many of the names nearest to a thing are in view with it. */
	names: 3,
	/** They count as in view this far across the half of the canvas they lie in. */
	namesShare: 0.9,
} as const;

/** Something the map is taken to. */
export interface Subject {
	/** What it covers of the page, in world meters. A place covers a single point. */
	covers: Bounds;
	/** For a place: the size its name is set in on paper, in points. */
	namePt?: number;
}

/** The scale at which a point as far from the middle as this comes into view. */
function scaleToShow(dx: number, dy: number, { widthPx, heightPx }: Viewport): number {
	const reach = FRAMING.namesShare / 2;
	return Math.min((widthPx * reach) / Math.abs(dx), (heightPx * reach) / Math.abs(dy));
}

/**
 * The view that shows a thing best, in the middle of the clear part of the canvas. `names` is where the
 * other names stand on the page.
 */
export function viewOfSubject(
	{ covers, namePt = FRAMING.areaNamePt }: Subject,
	names: readonly Point[],
	world: Bounds,
	viewport: Viewport,
): View {
	const clear = clearOf(viewport);
	const { centerX: x, centerY: y } = centeredView(covers);
	const whole = Math.min(
		(clear.widthPx * FRAMING.share) / (covers.maxX - covers.minX),
		(clear.heightPx * FRAMING.share) / (covers.maxY - covers.minY),
	);
	const readable = FRAMING.namePx / (namePt * METERS_PER_PT);
	const [company = 0] = names
		.map((name) => scaleToShow(name.x - x, name.y - y, clear))
		.sort((a, b) => b - a)
		.slice(FRAMING.names - 1);
	const fit = fitPixelsPerMeter(world, viewport);
	// Every name round it is shown from where a blank world opens.
	const home = homeMagnification(world, viewport) * fit;
	const pixelsPerMeter = Math.min(whole, Math.max(home, Math.min(readable, company)));
	const magnification = clampMagnification(pixelsPerMeter / fit, world, viewport);
	return viewAbout({ x, y }, magnification, world, viewport);
}
