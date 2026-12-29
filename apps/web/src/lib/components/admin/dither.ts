// The pixels the admin area's charts are drawn in, solid on one side and thinning toward the
// other by ordered dithering, as the site's scenes are shaded.

/** The order a block of four by four pixels fills in (a Bayer matrix). */
const ORDER = [
	[0, 8, 2, 10],
	[12, 4, 14, 6],
	[3, 11, 1, 9],
	[15, 7, 13, 5],
] as const;
const SIDE = ORDER.length;
const STEPS = SIDE * SIDE;

/** Whether a pixel is filled where a share of them are, from none at 0 to every one at 1. */
export function isFilled(column: number, row: number, share: number): boolean {
	return share * STEPS > (ORDER[row % SIDE]?.[column % SIDE] ?? 0);
}

/** A rectangle, as a part of an SVG path. */
export function rectPath(x: number, y: number, width: number, height: number): string {
	return `M${x},${y}h${width}v${height}h${-width}z`;
}
