// How a piece's picture is taken: from the south, looking down on it as the tilted map is seen.
// The bake draws by this, and the shading reads back from it where on the piece a pixel lies.

export const PICTURE = {
	/** A picture's side, in pixels. */
	sidePx: 224,
	/** What the picture spans, in the pieces' own units: a figure stands about two of them tall. */
	span: 3.3,
	/** Where the piece's foot stands across the picture, as a share of its side from the left. */
	footX: 0.44,
} as const;

/**
 * How each look is taken: the sine and cosine of how far down the camera looks, a figure being seen
 * lower than a token, which lies flat; where the foot stands down the picture, as a share of its
 * side; and the round the piece stands on, which its shadow begins from.
 */
export const CAMERA = {
	carved: { sin: 0.55, cos: 0.8352, footY: 0.77, base: { radius: 0.62, height: 0.24 } },
	token: { sin: 0.76, cos: 0.6499, footY: 0.6, base: { radius: 0.92, height: 0.36 } },
} as const;

/** A point nearer or farther than this from the foot, along the way the camera looks, is not drawn. */
export const DEPTH = 2.4;

/** A silhouette seen level from the front, which its shadow is cast by: its side in pixels, its half width and its height. */
export const SILHOUETTE = { sidePx: 64, halfWidth: 1.15, height: 2.3 } as const;
