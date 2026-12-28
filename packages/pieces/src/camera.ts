// How a piece's picture is laid out, and how a figure's is taken: from the south, looking down on
// it as the tilted map is seen. The bake draws by this, and whoever draws a piece places it by it.

/** A picture's side in the pixels a piece is drawn in. One of them is as large on the map as a pixel of a flag. */
const GRID_PX = 85;
/** Each of those pixels is this many across in the picture a backend is given, so that it keeps its edge when the map is magnified. */
const PIXEL_PX = 4;

export const PICTURE = {
	gridPx: GRID_PX,
	/** A picture's side, in pixels. */
	sidePx: GRID_PX * PIXEL_PX,
	/** What the picture spans, in the pieces' own units: a figure stands about two of them tall. */
	span: 3.3,
	/** Where the piece's foot stands across the picture, as a share of its side from the left. */
	footX: 0.44,
} as const;

/**
 * Where each look's foot stands down the picture, as a share of its side, and for a figure the sine
 * and cosine of how far down the camera looks. A token is seen from straight above.
 */
export const CAMERA = {
	carved: { sin: 0.55, cos: 0.8352, footY: 0.77 },
	token: { footY: 0.6 },
} as const;

/** A token's counter, in the piece's pixels: whoever outlines a token goes by this. */
export const COUNTER = {
	/** How wide its face is: an odd number, so that it has a middle pixel. */
	acrossPx: 45,
	/** The line round it. */
	linePx: 1,
	/** How far its foot shows under the face. */
	footPx: 3,
	/** The face's middle stands this far above where the token is put down. */
	abovePx: 4,
} as const;

/** The pixel a counter's face has its middle on: its column and its row in the picture. */
export const COUNTER_MIDDLE = {
	column: Math.round(PICTURE.footX * GRID_PX),
	row: Math.round(CAMERA.token.footY * GRID_PX) - COUNTER.abovePx,
} as const;

/** A point nearer or farther than this from the foot, along the way the camera looks, is not drawn. */
export const DEPTH = 2.4;
