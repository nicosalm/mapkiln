// How much room a painted area has around a point, for relief and for cover alike: the ground
// rises, and cover fades in, from an area's edge over a distance no longer than the room
// allows, so a thin stroke is raised and covered at once. The edge itself is roughened before
// either reads it (`natural-edge.ts`).
import { type Grid, localMax } from '../grid';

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
