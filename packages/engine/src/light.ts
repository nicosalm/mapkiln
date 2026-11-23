// The one light that shades everything drawn. The terrain is seen tilted from the south, and
// glyphs stand upright on it, so "the upper left of the page" for anything standing up means
// light from the west and from above: west faces are lit, east faces fall into shadow, and an
// upright glyph is shaded on its lower right. The light leans a little toward the viewer so
// the faces seen most (south faces) catch some of it.

const WEST = -1;
const TOWARD_VIEWER = 0.3;
const ABOVE = 1.1;
const LENGTH = Math.sqrt(WEST * WEST + TOWARD_VIEWER * TOWARD_VIEWER + ABOVE * ABOVE);

/** Unit vector toward the light, in world axes (x east, y south, z up). */
export const LIGHT = { x: WEST / LENGTH, y: TOWARD_VIEWER / LENGTH, z: ABOVE / LENGTH } as const;

/** Toward the light across the page, for upright glyphs: the upper left. */
export const LIGHT_ACROSS = { x: -Math.SQRT1_2, y: -Math.SQRT1_2 } as const;
