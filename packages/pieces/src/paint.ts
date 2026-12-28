// Paints a piece's picture from its tones (PLAN D161): its color in the light, two darker steps of
// it, and a line round it. A piece is drawn the same on every map, as a flag is: only its color is
// the map's. The screen and the export both draw what this gives.
import type { ColorRole, PieceItem } from '@map/scene';
import type { PieceArt } from './art';
import { CAMERA, PICTURE } from './camera';
import { TONE } from './tones';

type Rgb = readonly [red: number, green: number, blue: number];

export interface PieceDrawing {
	look: 'carved' | 'token';
	/** What the piece is made in, as `#rrggbb`. */
	color: string;
}

/** How a scene's piece is colored: the same on screen and in an export. */
export function pieceDrawing(
	{ look, color }: Pick<PieceItem, 'look' | 'color'>,
	palette: Readonly<Record<ColorRole, string>>,
): PieceDrawing {
	return { look, color: palette[color] };
}

/** The numbers a picture holds for each pixel: red, green, blue and opacity. */
const RGBA = 4;
const BYTE = 255;
const HEX_RADIX = 16;

/** The line round a piece and the pale of an emblem: a flag's own black and white, the same on every map. */
const INK: Rgb = [0x23, 0x26, 0x2b];
const PALE: Rgb = [0xf6, 0xf4, 0xee];
/** The line round a piece too dark for the ink to show on. */
const DEEP_INK: Rgb = [0x0e, 0x10, 0x13];
/** How far each tone of a piece is taken toward the ink. */
const TOWARD_INK = { mid: 0.2, shade: 0.42, fold: 0.68 } as const;
/** A dark piece is drawn the other way: its own color in the shade, and this far toward the pale in the light. */
const TOWARD_PALE = { light: 0.34, mid: 0.16 } as const;
/** A piece darker than this, of 255, is a dark one, and one lighter than the second bears a dark emblem. */
const DARK_BELOW = 70;
const LIGHT_ABOVE = 170;

const rgbOf = (hex: string) =>
	[1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), HEX_RADIX)) as unknown as Rgb;
const toward = (from: Rgb, to: Rgb, share: number) =>
	from.map((value, k) => Math.round(value + ((to[k] as number) - value) * share)) as unknown as Rgb;
const lightness = ([red, green, blue]: Rgb) => 0.2126 * red + 0.7152 * green + 0.0722 * blue;

/** What each tone is drawn in for a piece of a color, by the tone's number. */
function colorsOf(body: Rgb): readonly (Rgb | undefined)[] {
	const colors: (Rgb | undefined)[] = [];
	const own = lightness(body);
	if (own < DARK_BELOW) {
		colors[TONE.line] = DEEP_INK;
		colors[TONE.light] = toward(body, PALE, TOWARD_PALE.light);
		colors[TONE.mid] = toward(body, PALE, TOWARD_PALE.mid);
		colors[TONE.shade] = body;
		colors[TONE.fold] = DEEP_INK;
	} else {
		colors[TONE.line] = INK;
		colors[TONE.light] = body;
		colors[TONE.mid] = toward(body, INK, TOWARD_INK.mid);
		colors[TONE.shade] = toward(body, INK, TOWARD_INK.shade);
		colors[TONE.fold] = toward(body, INK, TOWARD_INK.fold);
	}
	colors[TONE.emblem] = own > LIGHT_ABOVE ? INK : PALE;
	return colors;
}

/** Fills one of the piece's pixels in a picture, which holds it several pixels across. */
function fill(picture: Uint8ClampedArray, pixel: number, [red, green, blue]: Rgb, opacity: number) {
	const { gridPx, sidePx } = PICTURE;
	const across = sidePx / gridPx;
	const left = (pixel % gridPx) * across;
	const top = Math.floor(pixel / gridPx) * across;
	for (let y = top; y < top + across; y++) {
		for (let x = left; x < left + across; x++) {
			const at = (y * sidePx + x) * RGBA;
			picture[at] = red;
			picture[at + 1] = green;
			picture[at + 2] = blue;
			picture[at + 3] = opacity;
		}
	}
}

/** A piece's picture in its color: red, green, blue and opacity to each pixel, `PICTURE.sidePx` a side. */
export function piecePicture(art: PieceArt, drawing: PieceDrawing): Uint8ClampedArray<ArrayBuffer> {
	const colors = colorsOf(rgbOf(drawing.color));
	const picture = new Uint8ClampedArray(PICTURE.sidePx ** 2 * RGBA);
	art.tones.forEach((tone, pixel) => {
		const color = colors[tone];
		if (color) fill(picture, pixel, color, BYTE);
	});
	return picture;
}

/**
 * The shadow under each look, in the piece's pixels: a flat round of the ink. Where its middle lies
 * from the foot, how far it reaches each way, and how dark it is, of 255.
 */
const SHADOW = {
	carved: { right: 4, down: 1, halfWidth: 13, halfHeight: 5 },
	token: { right: 2, down: 1, halfWidth: 24, halfHeight: 24 },
	opacity: 70,
} as const;

/**
 * The shadow under a piece, as a picture of the same size. It is apart from the piece, so that a
 * piece picked up can leave it on the ground, and the same for every piece of a look.
 */
export function pieceShadow(look: PieceDrawing['look']): Uint8ClampedArray<ArrayBuffer> {
	const { gridPx, sidePx, footX } = PICTURE;
	const { right, down, halfWidth, halfHeight } = SHADOW[look];
	const midX = footX * gridPx + right;
	const midY = CAMERA[look].footY * gridPx + down;
	const picture = new Uint8ClampedArray(sidePx ** 2 * RGBA);
	for (let pixel = 0; pixel < gridPx * gridPx; pixel++) {
		const x = ((pixel % gridPx) + 0.5 - midX) / halfWidth;
		const y = (Math.floor(pixel / gridPx) + 0.5 - midY) / halfHeight;
		if (x * x + y * y <= 1) fill(picture, pixel, INK, SHADOW.opacity);
	}
	return picture;
}
