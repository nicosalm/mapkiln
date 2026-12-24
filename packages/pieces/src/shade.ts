// Lights a piece's baked picture: its material worked into it, the map's own light on it, and the
// shadow it casts apart, so that a piece picked up can leave its shadow on the ground. The screen
// and the export both draw what this gives (PLAN D161).
import type { ColorRole, ColorScheme, PieceItem, PieceLookStyle } from '@map/scene';
import type { PieceArt } from './art';
import { CAMERA, DEPTH, PICTURE, SILHOUETTE } from './camera';
import { CHANNELS, type PieceMaterial, type Point, pieceMaterial, type Rgb } from './materials';

/** How a piece is to be lit. Colors are given as `#rrggbb`. */
export interface PieceLight {
	/** The way toward the map's light, as a unit vector: east, south and up. */
	toward: { x: number; y: number; z: number };
	sun: string;
	sky: string;
	/** What every piece is stained toward, and by how much, before it is lit. */
	stain: { color: string; share: number };
}

export interface PieceDrawing {
	look: 'carved' | 'token';
	material: string;
	/** What the piece is made in, what a token's raised figure is, and the ink of its lines. */
	color: string;
	raised: string;
	ink: string;
	light: PieceLight;
}

/** How a scene's piece is lit and colored, for `shadePiece`: the same on screen and in an export. */
export function pieceDrawing(
	{ look, color }: Pick<PieceItem, 'look' | 'color'>,
	{ material, ink, lit }: PieceLookStyle,
	palette: Readonly<Record<ColorRole, string>>,
	scheme: ColorScheme,
	toward: PieceLight['toward'],
): PieceDrawing {
	// A token's figure is the light tone, or the dark on a token that is itself light.
	const raised = palette[color === 'piece-light' ? 'piece-dark' : 'piece-light'];
	return {
		look,
		material,
		color: palette[color],
		raised,
		ink: palette[ink],
		light: { toward, ...lit[scheme] },
	};
}

/** The numbers a picture holds for each pixel: red, green, blue and opacity. */
const RGBA = 4;
const BYTE = 255;
const MIDDLE_BYTE = 128;
const REACH_BYTE = 127;
const HEX_RADIX = 16;
const GAMMA = 2.2;
const RAISED = 1;
const HOLLOW = 2;
/** How dark a hollow is beside the rest of the piece. */
const HOLLOW_SHADE = 0.34;
/** Two neighboring pixels this far apart in depth, or turned this far from each other, have a line between them. */
const FOLD_DEPTH = 0.16;
const FOLD_TURN = 0.5;
/** A fold's line is lighter than the one round the piece. */
const FOLD_LINE = 0.62;

const linearOf = Float64Array.from({ length: BYTE + 1 }, (_, value) => (value / BYTE) ** GAMMA);
const channelsOf = (hex: string) =>
	[1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), HEX_RADIX)) as [
		number,
		number,
		number,
	];
const linear = (hex: string): Rgb =>
	channelsOf(hex).map((value) => linearOf[value] ?? 0) as unknown as Rgb;
const toward = (from: Rgb, to: Rgb, share: number): Rgb =>
	from.map((value, k) => value + ((to[k] ?? 0) - value) * share) as unknown as Rgb;
/** Which way a surface faces along one axis, from -1 to 1, by the byte that keeps it. */
const turnOf = Float64Array.from(
	{ length: BYTE + 1 },
	(_, byte) => (byte - MIDDLE_BYTE) / REACH_BYTE,
);

/** The least light shown as each byte. */
const lightOfByte = Float64Array.from({ length: BYTE + 2 }, (_, byte) =>
	byte > BYTE ? Number.POSITIVE_INFINITY : byte === 0 ? 0 : ((byte - 0.5) / BYTE) ** GAMMA,
);
const LIGHT_STEPS = 4096;
/** The byte the light at the start of each step is shown as. */
const byteOfStep = Uint8Array.from(
	{ length: LIGHT_STEPS },
	(_, step) => lightOfByte.findIndex((least) => least > step / LIGHT_STEPS) - 1,
);

/** Light as a screen's byte. It is looked up because raising to a power would cost as much as the rest of the pixel. */
function shown(light: number): number {
	if (light <= 0) return 0;
	if (light >= 1) return BYTE;
	let byte = byteOfStep[Math.floor(light * LIGHT_STEPS)] as number;
	while (light >= (lightOfByte[byte + 1] as number)) byte += 1;
	return byte;
}

/** The pixels within a round of a pixel, as steps in the picture. */
function roundOf(radiusPx: number): { dx: number; dy: number; share: number }[] {
	const steps: { dx: number; dy: number; share: number }[] = [];
	const reach = Math.ceil(radiusPx);
	for (let dy = -reach; dy <= reach; dy++) {
		for (let dx = -reach; dx <= reach; dx++) {
			const share = Math.min(1, radiusPx + 0.5 - Math.hypot(dx, dy));
			if (share > 0) steps.push({ dx, dy, share });
		}
	}
	return steps;
}

/** How strongly the ink line lies at each pixel: round the piece, outside it, and along its folds. */
function lineOf(
	{ cover, near, east, up }: PieceArt,
	{ linePx }: PieceMaterial,
): Float32Array | undefined {
	if (linePx <= 0) return undefined;
	const side = PICTURE.sidePx;
	const line = new Float32Array(side * side);
	const round = roundOf(linePx);
	const foldDepth = (FOLD_DEPTH / (2 * DEPTH)) * BYTE;
	const at = (plane: Uint8Array, pixel: number) => plane[pixel] as number;
	const turn = (plane: Uint8Array, pixel: number) => turnOf[at(plane, pixel)] as number;
	const folds = (a: number, b: number) => {
		if (Math.abs(at(near, a) - at(near, b)) > foldDepth) return true;
		const [turnedEast, turnedUp] = [turn(east, a) - turn(east, b), turn(up, a) - turn(up, b)];
		return turnedEast * turnedEast + turnedUp * turnedUp > FOLD_TURN * FOLD_TURN;
	};
	for (let row = 1; row < side - 1; row++) {
		for (let column = 1; column < side - 1; column++) {
			const pixel = row * side + column;
			const covered = at(cover, pixel);
			if (covered === 0) continue;
			const inside =
				covered === BYTE &&
				at(cover, pixel - 1) === BYTE &&
				at(cover, pixel + 1) === BYTE &&
				at(cover, pixel - side) === BYTE &&
				at(cover, pixel + side) === BYTE;
			if (covered === BYTE && (folds(pixel - 1, pixel + 1) || folds(pixel - side, pixel + side))) {
				line[pixel] = FOLD_LINE;
			}
			// The line outside is thickest nearest the piece, so only the pixels along its edge draw any.
			if (inside) continue;
			for (const { dx, dy, share } of round) {
				const [x, y] = [column + dx, row + dy];
				if (x < 1 || y < 1 || x >= side - 1 || y >= side - 1) continue;
				const beside = y * side + x;
				if (at(cover, beside) === BYTE) continue;
				line[beside] = Math.max(line[beside] as number, share * (covered / BYTE));
			}
		}
	}
	return line;
}

/**
 * A piece that is lit but not colored yet. A pixel's light is the piece's color times `gain`, plus
 * `lift`, so each shape is lit once and giving it a color costs little.
 */
interface LitPiece {
	/** The pixels with anything in them, by their places in the picture. */
	places: Uint32Array;
	/** Red, green and blue for each of them, in linear light. */
	gain: Float32Array;
	lift: Float32Array;
	/** Which of them are of a token's raised figure. */
	raised: Uint8Array;
	/** The opacity of each, as a byte. */
	opacity: Uint8ClampedArray;
}

function lightPiece(art: PieceArt, drawing: PieceDrawing): LitPiece {
	const side = PICTURE.sidePx;
	const { sin, cos, footY } = CAMERA[drawing.look];
	const { light } = drawing;
	const material = pieceMaterial(drawing.material);
	const ink = linear(drawing.ink);
	// The pieces' own axes: east, up and south, where the map's are east, south and up.
	const [lx, ly, lz] = [light.toward.x, light.toward.z, light.toward.y];
	// Half way between the light and whoever looks: what a highlight faces.
	const [hx, hy, hz] = [lx, ly + sin, lz + cos];
	const half = Math.hypot(hx, hy, hz) || 1;
	const line = lineOf(art, material);
	const holds = (pixel: number) => art.cover[pixel] !== 0 || (line?.[pixel] ?? 0) !== 0;
	let count = 0;
	for (let pixel = 0; pixel < side * side; pixel++) if (holds(pixel)) count += 1;
	const lit: LitPiece = {
		places: new Uint32Array(count),
		gain: new Float32Array(count * CHANNELS),
		lift: new Float32Array(count * CHANNELS),
		raised: new Uint8Array(count),
		opacity: new Uint8ClampedArray(count),
	};
	const shade = { gain: new Float64Array(CHANNELS), lift: new Float64Array(CHANNELS) };
	const point: Point = {
		x: 0,
		y: 0,
		z: 0,
		lit: 0,
		glint: 0,
		open: 0,
		facing: 0,
		column: 0,
		row: 0,
		sun: linear(light.sun),
		sky: linear(light.sky),
		ink,
	};
	let index = 0;
	for (let pixel = 0; pixel < side * side; pixel++) {
		if (!holds(pixel)) continue;
		const cover = (art.cover[pixel] as number) / BYTE;
		const inked = line?.[pixel] ?? 0;
		/** How much of the pixel is the piece's own surface: the rest is ink. */
		let own = 0;
		if (cover > 0) {
			const column = pixel % side;
			const row = Math.floor(pixel / side);
			const nx = turnOf[art.east[pixel] as number] as number;
			const ny = turnOf[art.up[pixel] as number] as number;
			// What faces away from the camera is not in the picture: the last axis is what is left, southward or up.
			const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
			const py = (footY - (row + 0.5) / side) * PICTURE.span;
			const near = ((art.near[pixel] as number) / BYTE) * 2 * DEPTH - DEPTH;
			point.x = ((column + 0.5) / side - PICTURE.footX) * PICTURE.span;
			point.y = py * cos + near * sin;
			point.z = near * cos - py * sin;
			point.lit = Math.max(0, nx * lx + ny * ly + nz * lz);
			point.glint = Math.max(0, (nx * hx + ny * hy + nz * hz) / half);
			point.open = (art.open[pixel] as number) / BYTE;
			point.facing = Math.max(0, ny * sin + nz * cos);
			point.column = column;
			point.row = row;
			material.shade(point, shade);
			// Along the edge the piece lies over its line, by as much of the pixel as it covers.
			own = cover === 1 ? 1 - inked : cover / (cover + inked * (1 - cover));
		}
		const part = art.part[pixel];
		const strength = part === HOLLOW ? own * HOLLOW_SHADE : own;
		for (let k = 0; k < CHANNELS; k++) {
			lit.gain[index * CHANNELS + k] = (shade.gain[k] as number) * strength;
			lit.lift[index * CHANNELS + k] =
				(shade.lift[k] as number) * strength + (ink[k] as number) * (1 - own);
		}
		lit.places[index] = pixel;
		lit.raised[index] = part === RAISED ? 1 : 0;
		lit.opacity[index] = (cover + inked * (1 - cover)) * BYTE;
		index += 1;
	}
	return lit;
}

/** Each piece's art as it was last lit, with what it was lit by. */
const litKept = new WeakMap<PieceArt, { by: string; lit: LitPiece }>();

function litPiece(art: PieceArt, drawing: PieceDrawing): LitPiece {
	const { look, material, ink, light } = drawing;
	const by = JSON.stringify([look, material, ink, light.toward, light.sun, light.sky]);
	const kept = litKept.get(art);
	if (kept?.by === by) return kept.lit;
	const lit = lightPiece(art, drawing);
	litKept.set(art, { by, lit });
	return lit;
}

/**
 * A piece's picture, lit and made of what the drawing says: red, green, blue and opacity to each
 * pixel, `PICTURE.sidePx` a side.
 */
export function piecePicture(art: PieceArt, drawing: PieceDrawing): Uint8ClampedArray<ArrayBuffer> {
	const { places, gain, lift, raised, opacity } = litPiece(art, drawing);
	const { stain } = drawing.light;
	const stainedBy = linear(stain.color);
	const stained = (hex: string) => toward(linear(hex), stainedBy, stain.share);
	const colors = [stained(drawing.color), stained(drawing.raised)] as const;
	const picture = new Uint8ClampedArray(PICTURE.sidePx ** 2 * RGBA);
	for (let index = 0; index < places.length; index++) {
		const color = colors[raised[index] as 0 | 1];
		const at = (places[index] as number) * RGBA;
		for (let k = 0; k < CHANNELS; k++) {
			const own = index * CHANNELS + k;
			picture[at + k] = shown((lift[own] as number) + (gain[own] as number) * (color[k] as number));
		}
		picture[at + CHANNELS] = opacity[index] as number;
	}
	return picture;
}

/** How dark the shadow is where the piece stands and at its end, and how it softens on the way. */
const SHADOW = {
	strength: 0.46,
	/** Lost by the time it falls from this high on the piece. */
	fadeAt: 3.2,
	/** The ground under and round the foot is darker still, out to this far from the middle. */
	contact: 0.5,
	/** From this far inside the edge of the round it stands on, to this far beyond it. */
	contactWithin: 0.12,
	contactBeyond: 0.3,
	/** The light stands no lower than this over its distance along the ground, or a shadow would leave the picture. */
	leastRise: 1.15,
	/** How far either way it is softened at the height of a figure's head, and by how much of that at its foot. */
	softest: 0.198,
	footSoftness: 0.25,
	/** It ends a little past the top of the silhouette, where the softened edge does. */
	reach: 1.1,
	smoothPx: 3,
	/** The round it stands on has a shadow with an edge this soft. */
	baseEdge: 0.09,
} as const;

/** Running sums over the silhouette, which tell how much of any box it fills from the box's four corners. */
function silhouetteSums(silhouette: Uint8Array): Float64Array {
	const { sidePx } = SILHOUETTE;
	const across = sidePx + 1;
	const sums = new Float64Array(across * across);
	for (let row = 0; row < sidePx; row++) {
		let along = 0;
		for (let column = 0; column < sidePx; column++) {
			along += (silhouette[row * sidePx + column] as number) / BYTE;
			sums[(row + 1) * across + column + 1] = (sums[row * across + column + 1] as number) + along;
		}
	}
	return sums;
}

/** How much of the silhouette lies west and north of a point, given in its own pixels. */
function sumTo(sums: Float64Array, x: number, y: number): number {
	const { sidePx } = SILHOUETTE;
	const across = sidePx + 1;
	const inX = Math.min(sidePx, Math.max(0, x));
	const inY = Math.min(sidePx, Math.max(0, y));
	const i = Math.min(sidePx - 1, Math.floor(inX));
	const j = Math.min(sidePx - 1, Math.floor(inY));
	const [u, v] = [inX - i, inY - j];
	const at = j * across + i;
	const north = (sums[at] as number) * (1 - u) + (sums[at + 1] as number) * u;
	const south = (sums[at + across] as number) * (1 - u) + (sums[at + across + 1] as number) * u;
	return north * (1 - v) + south * v;
}

/**
 * The shadow a piece casts on level ground, as a picture of the same size: its silhouette laid down
 * away from the light. It is the same whatever the piece is made of, so whoever draws many of one
 * shape makes it once.
 */
export function pieceShadow(
	art: PieceArt,
	look: PieceDrawing['look'],
	to: PieceLight['toward'],
): Uint8ClampedArray<ArrayBuffer> {
	const side = PICTURE.sidePx;
	const { span, footX } = PICTURE;
	const { sin, footY, base } = CAMERA[look];
	const level = Math.hypot(to.x, to.y);
	const [ax, az] = level > 0 ? [-to.x / level, -to.y / level] : [0, 0];
	const rise = level > 0 ? Math.max(SHADOW.leastRise, to.z / level) : Number.POSITIVE_INFINITY;
	const { sidePx, halfWidth, height } = SILHOUETTE;
	const sums = silhouetteSums(art.silhouette);
	const columnsPerUnit = sidePx / (2 * halfWidth);
	const rowsPerUnit = sidePx / height;
	const tallest = height * SHADOW.reach;
	const softnessAt = (up: number) => SHADOW.softest * (SHADOW.footSoftness + up / height);
	const contactAcross = SHADOW.contactWithin + SHADOW.contactBeyond;

	// The round under the foot, and the silhouette's strip away from the light.
	const round = base.radius + SHADOW.contactBeyond;
	const long = tallest / rise;
	const wide = halfWidth + softnessAt(tallest);
	const reachOf = (away: number, aside: number) => ({
		least: Math.min(-round, long * away - wide * aside, -wide * aside),
		most: Math.max(round, long * away + wide * aside, wide * aside),
	});
	const [east, south] = [reachOf(ax, Math.abs(az)), reachOf(az, Math.abs(ax))];
	const margin = SHADOW.smoothPx + 1;
	const columnOf = (x: number) => (x / span + footX) * side;
	const rowOf = (z: number) => ((z * sin) / span + footY) * side;
	// The part of the picture the shadow can reach. The rest is left empty.
	const within = {
		left: Math.max(0, Math.floor(columnOf(east.least)) - margin),
		right: Math.min(side, Math.ceil(columnOf(east.most)) + margin),
		top: Math.max(0, Math.floor(rowOf(south.least)) - margin),
		bottom: Math.min(side, Math.ceil(rowOf(south.most)) + margin),
	};
	const columns = within.right - within.left;
	const rows = within.bottom - within.top;

	const dark = new Float32Array(columns * rows);
	for (let row = 0; row < rows; row++) {
		for (let column = 0; column < columns; column++) {
			// The point of the ground this pixel shows.
			const x = ((within.left + column + 0.5) / side - footX) * span;
			const z = (((within.top + row + 0.5) / side - footY) * span) / sin;
			const along = x * ax + z * az;
			const across = x * -az + z * ax;
			const up = along * rise;
			let cast = 0;
			if (up >= 0 && up <= tallest) {
				const soft = softnessAt(up);
				if (Math.abs(across) - soft <= halfWidth) {
					const x0 = (across - soft + halfWidth) * columnsPerUnit;
					const x1 = (across + soft + halfWidth) * columnsPerUnit;
					const y0 = (height - up - soft) * rowsPerUnit;
					const y1 = (height - up + soft) * rowsPerUnit;
					const filled =
						sumTo(sums, x1, y1) - sumTo(sums, x0, y1) - sumTo(sums, x1, y0) + sumTo(sums, x0, y0);
					cast = (filled / ((x1 - x0) * (y1 - y0))) * (1 - up / SHADOW.fadeAt);
				}
			}
			// The round it stands on, swept along the ground as far as its own height throws it.
			const past = along - Math.max(0, Math.min(base.height / rise, along));
			const fromBase = Math.sqrt(past * past + across * across) - base.radius;
			cast = Math.max(cast, Math.min(1, Math.max(0, 0.5 - fromBase / SHADOW.baseEdge)));
			const outside = Math.sqrt(x * x + z * z) - base.radius + SHADOW.contactWithin;
			const beside = Math.max(0, Math.min(1, 1 - outside / contactAcross));
			dark[row * columns + column] =
				Math.max(cast * SHADOW.strength, beside * beside * SHADOW.contact) * BYTE;
		}
	}
	const soft = softened(dark, columns, rows);
	const picture = new Uint8ClampedArray(side * side * RGBA);
	for (let row = 0; row < rows; row++) {
		const first = (within.top + row) * side + within.left;
		for (let column = 0; column < columns; column++) {
			picture[(first + column) * RGBA + CHANNELS] = soft[row * columns + column] as number;
		}
	}
	return picture;
}

/** A picture with each pixel the mean of those round it, along its rows and then down its columns. */
function softened(picture: Float32Array, columns: number, rows: number): Float32Array {
	const alongRows = smoothed(picture, { lines: rows, length: columns, step: 1, next: columns });
	return smoothed(alongRows, { lines: columns, length: rows, step: columns, next: 1 });
}

/** Each pixel of a line of pixels the mean of those round it, kept as a running sum. */
function smoothed(
	from: Float32Array,
	{ lines, length, step, next }: { lines: number; length: number; step: number; next: number },
): Float32Array {
	const reach = SHADOW.smoothPx;
	const across = 2 * reach + 1;
	const to = new Float32Array(from.length);
	for (let line = 0; line < lines; line++) {
		const first = line * next;
		const last = first + (length - 1) * step;
		let sum = (from[first] as number) * (reach + 1);
		for (let place = 1; place <= reach; place++) {
			sum += from[Math.min(last, first + place * step)] as number;
		}
		for (let at = first; at <= last; at += step) {
			to[at] = sum / across;
			sum +=
				(from[Math.min(last, at + (reach + 1) * step)] as number) -
				(from[Math.max(first, at - reach * step)] as number);
		}
	}
	return to;
}
