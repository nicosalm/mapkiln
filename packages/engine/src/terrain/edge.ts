// How the edge of a painted area is shaped, for relief and for cover alike. An area keeps the
// shape it was painted with and still loses the brush's outline: its edge wanders inward by a
// share that swings from place to place, of an amount that depends on how much room the area
// has around the point. A thin stroke, with little room, hardly wanders.
import { noise3 } from '@map/shared';
import { type Grid, localMax } from '../grid';
import { clamp01 } from '../math';

const HALF = 0.5;
/**
 * Noise mostly stays near the middle of its range. A wander stretches it by this much (and
 * clips it), so an edge really ranges from not moved at all to moved by the full amount.
 */
const WANDER_CONTRAST = 1.6;
/** An edge swings broadly and, in this share, more finely, the finer this much shorter. */
const BROAD_SHARE = 0.65;
const FINER_WAVELENGTH = 0.4;

/** The share of its full wander an edge takes at a point, 0 to 1: broad bays with finer ones on them. */
export function wanderShare(
	x: number,
	y: number,
	wavelengthM: number,
	z: number,
	seed: number,
): number {
	const u = x / wavelengthM;
	const v = y / wavelengthM;
	const swing =
		BROAD_SHARE * noise3(u, v, z, seed) +
		(1 - BROAD_SHARE) * noise3(u / FINER_WAVELENGTH, v / FINER_WAVELENGTH, z, seed + 1);
	return clamp01(HALF + WANDER_CONTRAST * HALF * swing);
}

/**
 * How much room an area has around each cell of a window: the deepest it runs within
 * `roomCells` cells, counted no deeper than that many cells. `depth` is how far inside the
 * area each cell lies, in meters.
 */
export function roomAround(window: Grid, depth: Float64Array, roomCells: number): Float64Array {
	const capM = roomCells * window.cell;
	return localMax(
		window,
		depth.map((inside) => Math.min(inside, capM)),
		roomCells,
	);
}

/**
 * The padding a tile's window needs for `roomAround` to be right over the tile: the room is
 * read `roomCells` away, from depths that must themselves be exact that far.
 */
export function roomPadCells(roomCells: number): number {
	return roomCells * 2;
}
