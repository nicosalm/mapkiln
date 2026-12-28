// A piece is drawn in pixels, as a flag is (PLAN D161): each pixel of its picture is one of a few
// tones, and the piece's color says what each tone is. The pictures are baked once (`bake.ts`).

/**
 * What a pixel of a piece is: nothing, the line round it, its color in the light, half way and in
 * the shade, a line where one part of it stands before another, or a token's emblem.
 */
export const TONE = {
	clear: 0,
	line: 1,
	light: 2,
	mid: 3,
	shade: 4,
	fold: 5,
	emblem: 6,
} as const;
export type Tone = (typeof TONE)[keyof typeof TONE];
