// Lights a piece's baked picture: its material worked into it, the map's own light on it, and the
// shadow it casts apart, so that a piece picked up can leave its shadow on the ground. The screen
// and the export both draw what this gives (PLAN D161).
import type { ColorRole, ColorScheme, PieceItem, PieceLookStyle } from '@map/scene';
import type { PieceArt } from './art';
import { CAMERA, DEPTH, PICTURE, SILHOUETTE } from './camera';
import { type PieceMaterial, type Point, pieceMaterial, type Rgb } from './materials';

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

const CHANNELS = 4;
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
const shown = (value: number) => Math.max(0, Math.min(1, value)) ** (1 / GAMMA) * BYTE;
const toward = (from: Rgb, to: Rgb, share: number): Rgb =>
	from.map((value, k) => value + ((to[k] ?? 0) - value) * share) as unknown as Rgb;
const turnOf = (byte: number | undefined) => ((byte ?? MIDDLE_BYTE) - MIDDLE_BYTE) / REACH_BYTE;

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
	const fold = (a: number, b: number) =>
		Math.abs((near[a] ?? 0) - (near[b] ?? 0)) > (FOLD_DEPTH / (2 * DEPTH)) * BYTE ||
		Math.hypot(turnOf(east[a]) - turnOf(east[b]), turnOf(up[a]) - turnOf(up[b])) > FOLD_TURN;
	for (let row = 1; row < side - 1; row++) {
		for (let column = 1; column < side - 1; column++) {
			const pixel = row * side + column;
			if (cover[pixel] === BYTE) {
				if (fold(pixel - 1, pixel + 1) || fold(pixel - side, pixel + side)) line[pixel] = FOLD_LINE;
				continue;
			}
			let most = 0;
			for (const { dx, dy, share } of round) {
				const [x, y] = [column + dx, row + dy];
				if (x < 0 || y < 0 || x >= side || y >= side) continue;
				most = Math.max(most, share * ((cover[y * side + x] ?? 0) / BYTE));
			}
			line[pixel] = most;
		}
	}
	return line;
}

/**
 * A piece's picture, lit and made of what the drawing says: red, green, blue and opacity to each
 * pixel, `PICTURE.sidePx` a side.
 */
export function piecePicture(art: PieceArt, drawing: PieceDrawing): Uint8ClampedArray<ArrayBuffer> {
	const side = PICTURE.sidePx;
	const { sin, cos, footY } = CAMERA[drawing.look];
	const { light } = drawing;
	const material = pieceMaterial(drawing.material);
	const stain = linear(light.stain.color);
	const stained = (hex: string) => toward(linear(hex), stain, light.stain.share);
	const body = stained(drawing.color);
	const raised = stained(drawing.raised);
	const ink = linear(drawing.ink);
	const sun = linear(light.sun);
	const sky = linear(light.sky);
	// The pieces' own axes: east, up and south, where the map's are east, south and up.
	const [lx, ly, lz] = [light.toward.x, light.toward.z, light.toward.y];
	// Half way between the light and whoever looks: what a highlight faces.
	const [hx, hy, hz] = [lx, ly + sin, lz + cos];
	const half = Math.hypot(hx, hy, hz) || 1;
	const line = lineOf(art, material);
	const picture = new Uint8ClampedArray(side * side * CHANNELS);
	for (let row = 0; row < side; row++) {
		for (let column = 0; column < side; column++) {
			const pixel = row * side + column;
			const cover = (art.cover[pixel] ?? 0) / BYTE;
			const inked = line?.[pixel] ?? 0;
			if (cover === 0 && inked === 0) continue;
			let color: Rgb = ink;
			if (cover > 0) {
				const nx = turnOf(art.east[pixel]);
				const ny = turnOf(art.up[pixel]);
				// What faces away from the camera is not in the picture: the last axis is what is left, southward or up.
				const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
				const px = ((column + 0.5) / side - PICTURE.footX) * PICTURE.span;
				const py = (footY - (row + 0.5) / side) * PICTURE.span;
				const near = ((art.near[pixel] ?? 0) / BYTE) * 2 * DEPTH - DEPTH;
				const part = art.part[pixel];
				const point: Point = {
					x: px,
					y: py * cos + near * sin,
					z: near * cos - py * sin,
					nx,
					ny,
					nz,
					lit: Math.max(0, nx * lx + ny * ly + nz * lz),
					glint: Math.max(0, (nx * hx + ny * hy + nz * hz) / half),
					open: (art.open[pixel] ?? 0) / BYTE,
					facing: Math.max(0, ny * sin + nz * cos),
					column,
					row,
					color: part === RAISED ? raised : body,
					sun,
					sky,
					ink,
				};
				color = material.at(point);
				if (part === HOLLOW) color = toward([0, 0, 0], color, HOLLOW_SHADE);
				color = toward(color, ink, cover < 1 ? 0 : inked);
			}
			// Along the edge the piece lies over its line, by as much of the pixel as it covers.
			const alpha = cover + inked * (1 - cover);
			const share = cover === 1 ? 1 : alpha > 0 ? cover / alpha : 0;
			const mixed = toward(ink, color, share);
			const at = pixel * CHANNELS;
			for (let k = 0; k < mixed.length; k++) picture[at + k] = shown(mixed[k] ?? 0);
			picture[at + mixed.length] = alpha * BYTE;
		}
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
	softest: 0.17,
	looks: 7,
	smoothPx: 3,
	/** The round it stands on has a shadow with an edge this soft. */
	baseEdge: 0.09,
} as const;

/**
 * The shadow a piece casts on level ground, as a picture of the same size: its silhouette laid down
 * away from the light. It takes longer to make than the piece's own picture, and is the same
 * whatever the piece is made of, so whoever draws many of one shape makes it once.
 */
export function pieceShadow(
	art: PieceArt,
	look: PieceDrawing['look'],
	to: PieceLight['toward'],
): Uint8ClampedArray<ArrayBuffer> {
	const side = PICTURE.sidePx;
	const { sin, footY, base } = CAMERA[look];
	const level = Math.hypot(to.x, to.y);
	const [ax, az] = level > 0 ? [-to.x / level, -to.y / level] : [0, 0];
	const rise = level > 0 ? Math.max(SHADOW.leastRise, to.z / level) : Number.POSITIVE_INFINITY;
	const { sidePx, halfWidth, height } = SILHOUETTE;
	const silhouetteAt = (across: number, up: number) => {
		const column = Math.floor((across / (2 * halfWidth) + 0.5) * sidePx);
		const row = Math.floor((1 - up / height) * sidePx);
		if (column < 0 || row < 0 || column >= sidePx || row >= sidePx) return 0;
		return (art.silhouette[row * sidePx + column] ?? 0) / BYTE;
	};
	const picture = new Uint8ClampedArray(side * side * CHANNELS);
	for (let row = 0; row < side; row++) {
		for (let column = 0; column < side; column++) {
			// The point of the ground this pixel shows.
			const x = ((column + 0.5) / side - PICTURE.footX) * PICTURE.span;
			const z = (((row + 0.5) / side - footY) * PICTURE.span) / sin;
			const along = x * ax + z * az;
			const across = x * -az + z * ax;
			const up = along * rise;
			let cast = 0;
			if (up >= 0 && up <= height * 1.1) {
				const soft = SHADOW.softest * (0.25 + up / height);
				const reached = Math.abs(across) - soft <= halfWidth;
				for (let i = 0; reached && i < SHADOW.looks; i++) {
					for (let j = 0; j < SHADOW.looks; j++) {
						const di = (i / (SHADOW.looks - 1) - 0.5) * 2 * soft;
						const dj = (j / (SHADOW.looks - 1) - 0.5) * 2 * soft;
						cast += silhouetteAt(across + di, Math.max(0, up + dj));
					}
				}
				cast = (cast / SHADOW.looks ** 2) * (1 - up / SHADOW.fadeAt);
			}
			// The round it stands on, swept along the ground as far as its own height throws it.
			const swept = Math.max(0, Math.min(base.height / rise, along));
			const fromBase = Math.hypot(along - swept, across) - base.radius;
			cast = Math.max(cast, Math.min(1, Math.max(0, 0.5 - fromBase / SHADOW.baseEdge)));
			const { contactWithin, contactBeyond } = SHADOW;
			const past = Math.hypot(x, z) - base.radius + contactWithin;
			const beside = Math.max(0, Math.min(1, 1 - past / (contactWithin + contactBeyond)));
			const dark = Math.max(cast * SHADOW.strength, beside * beside * SHADOW.contact);
			picture[(row * side + column) * CHANNELS + CHANNELS - 1] = dark * BYTE;
		}
	}
	return softened(picture);
}

/** A shadow with what is left of the steps in its silhouette smoothed away. */
function softened(picture: Uint8ClampedArray<ArrayBuffer>): Uint8ClampedArray<ArrayBuffer> {
	const side = PICTURE.sidePx;
	const reach = SHADOW.smoothPx;
	let from = Float32Array.from(
		{ length: side * side },
		(_, i) => picture[i * CHANNELS + CHANNELS - 1] ?? 0,
	);
	for (const step of [1, side]) {
		const to = new Float32Array(side * side);
		for (let i = 0; i < to.length; i++) {
			const along = step === 1 ? i % side : Math.floor(i / side);
			let sum = 0;
			for (let d = -reach; d <= reach; d++) {
				const at = Math.min(side - 1, Math.max(0, along + d));
				sum += from[i + (at - along) * step] ?? 0;
			}
			to[i] = sum / (2 * reach + 1);
		}
		from = to;
	}
	from.forEach((dark, i) => {
		picture[i * CHANNELS + CHANNELS - 1] = dark;
	});
	return picture;
}
