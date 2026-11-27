// How a chosen brush size becomes what paints. Precision follows the brush, and no stroke is
// thinner than the map can hold at its scale, so every allowed size paints what it shows.
import { finestStrokeM } from '@map/engine';
import { surfaceGenerator } from '@map/packs';
import {
	CLOSE_OUTLINE_MIN_PX,
	CLOSE_OUTLINE_OF_BRUSH,
	CORRIDOR_MAX_PX,
	CORRIDOR_OF_BRUSH,
	METERS_PER_MM,
} from './config';

export interface BrushSizing {
	/** Below this width a stroke would break up at the map's scale. */
	finestPx: number;
	/** The chosen size, or the finest the map holds at this zoom. */
	paintPx: number;
	/** How far the coastline may wander from the painted edge. */
	corridorPx: number;
	/** A stroke ending this near its start is a closed outline, and its inside is filled. */
	closePx: number;
}

/**
 * `finestM` is the narrowest a stroke of the tool in hand may be on the ground: for a brush
 * that paints, the finest the surface holds at the map's scale.
 */
export function brushSizing(
	chosenPx: number,
	pixelsPerMeter: number,
	finestM = finestStrokeM(surfaceGenerator, METERS_PER_MM),
): BrushSizing {
	const finestPx = Math.ceil(finestM * pixelsPerMeter);
	const paintPx = Math.max(chosenPx, finestPx);
	return {
		finestPx,
		paintPx,
		corridorPx: Math.min(CORRIDOR_MAX_PX, paintPx * CORRIDOR_OF_BRUSH),
		closePx: Math.max(CLOSE_OUTLINE_MIN_PX, paintPx * CLOSE_OUTLINE_OF_BRUSH),
	};
}
