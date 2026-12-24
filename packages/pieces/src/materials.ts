// What a piece is made of in each map style, registered by id: glazed clay, an engraved plate,
// turned wood, brushed paint. A material is a rule that says how light a point of a piece is and
// what is worked into its surface, so a new one is one entry here and no picture is drawn twice.

export type Rgb = readonly [red: number, green: number, blue: number];

/** A point of a piece as a material sees it. Colors are in linear light, from 0 to 1. */
export interface Point {
	/** Where it lies in the piece's own units: east, up and south. */
	x: number;
	y: number;
	z: number;
	/** How squarely it faces the light, from 0 where it faces away. */
	lit: number;
	/** How squarely it faces the light's reflection: 1 is the middle of a highlight. */
	glint: number;
	/** How much of the sky it sees, and how squarely it faces whoever looks. */
	open: number;
	facing: number;
	/** Its pixel in the picture. */
	column: number;
	row: number;
	/** The light's color, the sky's, and the ink lines are drawn in. */
	sun: Rgb;
	sky: Rgb;
	ink: Rgb;
}

/**
 * How a point shows the piece's color: each channel of the color times `gain`, plus `lift`. A piece is
 * lit once for all its colors, so a material cannot use the color in any other way.
 */
export interface Shade {
	gain: Float64Array;
	lift: Float64Array;
}

export interface PieceMaterial {
	/** How wide the ink line round the piece is, in pixels of its picture, and along the folds within; none at 0. */
	linePx: number;
	/** Works out how a point shows and writes it into `shade`. */
	shade(point: Point, shade: Shade): void;
}

const { abs, floor, max, min, sqrt } = Math;
export const CHANNELS = 3;
const BLUE = 2;
const clamp01 = (value: number) => min(1, max(0, value));
const eased = (t: number) => t * t * (3 - 2 * t);
const smooth = (from: number, to: number, value: number) =>
	eased(clamp01((value - from) / (to - from)));
const mix = (a: number, b: number, share: number) => a + (b - a) * share;
const cubed = (value: number) => value * value * value;
const squared = (value: number) => value * value;

/** A number from 0 to 1 that a cell of a lattice always has. */
function hash(i: number, j: number, k: number): number {
	let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1440662683);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const alongEdge = (i: number, j: number, k: number, u: number) =>
	mix(hash(i, j, k), hash(i + 1, j, k), u);
const acrossFace = (i: number, j: number, k: number, u: number, v: number) =>
	mix(alongEdge(i, j, k, u), alongEdge(i, j + 1, k, u), v);

/** Smooth noise from 0 to 1, a cell of it one unit across. */
function noise(x: number, y: number, z: number): number {
	const i = floor(x);
	const j = floor(y);
	const k = floor(z);
	const u = eased(x - i);
	const v = eased(y - j);
	return mix(acrossFace(i, j, k, u, v), acrossFace(i, j, k + 1, u, v), eased(z - k));
}

/** How deep a point lies in a round speck: a cell of the lattice in five has one, somewhere in it. */
function speckAt(x: number, y: number, z: number): number {
	const i = floor(x);
	const j = floor(y);
	const k = floor(z);
	if (hash(i, j, k) > 0.2) return 0;
	const middle = (salt: number) => 0.3 + 0.4 * hash(i + salt, j - salt, k + 3 * salt);
	const away = sqrt(
		squared(x - i - middle(17)) + squared(y - j - middle(29)) + squared(z - k - middle(41)),
	);
	return 1 - smooth(0.1, 0.26, away);
}

/** A high power, for how tight a highlight is, by squaring. */
function tight(value: number, doublings: number): number {
	let result = value;
	for (let i = 0; i < doublings; i++) result *= result;
	return result;
}

/** The clay an edge breaks through the glaze to. */
const BARE_CLAY: Rgb = [0.9, 0.83, 0.72];

/**
 * Atlas: fired clay under a clear glaze. The glaze pools darker in the creases and breaks pale
 * along the edges, is speckled with iron, and holds a hard highlight and a broad soft one.
 */
const glaze: PieceMaterial = {
	linePx: 0,
	shade({ x, y, z, lit, open, facing, glint, sun, sky }, { gain, lift }) {
		const pooled = 1 - open;
		const cloud = noise(x * 5, y * 5, z * 5) - 0.5;
		// Iron in the clay comes through as round specks, few and soft-edged.
		const speck = speckAt(x * 11, y * 11, z * 11) * 0.2;
		const depth = 1 - 0.42 * pooled + 0.16 * cloud - speck * (1 - pooled);
		const breaking = smooth(0.93, 1, open) * smooth(0.75, 0.25, facing) * 0.16;
		const sunny = 0.1 + 1.05 * lit * (0.45 + 0.55 * open);
		const highlight = tight(glint, 5) * 0.62 + tight(glint, 2) * 0.1;
		const rim = cubed(1 - facing) * 0.16 * open;
		for (let k = 0; k < CHANNELS; k++) {
			const sunOf = sun[k] as number;
			const skyOf = sky[k] as number;
			const light = sunOf * sunny + skyOf * 0.5 * open;
			gain[k] = depth * (1 - breaking) * light;
			lift[k] = (BARE_CLAY[k] as number) * breaking * light + sunOf * highlight + skyOf * rim;
		}
	},
};

/** How far apart engraved lines run, in pixels of the picture, and what of that the ink takes at its most. */
const HATCH_PX = 5;

/** How much of a set of lines running one way is ink at a point this far across them, by how deep the shade is. */
function hatched(across: number, shade: number, from: number, full: number): number {
	const width = smooth(from, full, shade) * 0.5;
	if (width <= 0) return 0;
	const off = abs(((((across / HATCH_PX) % 1) + 1) % 1) - 0.5) * 2;
	return smooth(1 - width - 0.2, 1 - width + 0.2, off);
}

/**
 * Ink: an engraving of the piece. Paper where the light falls, a flat tint of its color, and its
 * shade hatched in ink: lines one way in the half shade, and a second set across them in the deep.
 */
const plate: PieceMaterial = {
	linePx: 2.4,
	shade({ lit, open, column, row, sun, sky, ink }, { gain, lift }) {
		const light = lit * (0.5 + 0.5 * open);
		const dark = 1 - light;
		const paper = smooth(0.62, 0.9, light) * 0.2;
		const inked =
			max(hatched(column + row, dark, 0.42, 1), hatched(column - row, dark, 0.72, 1.12)) * 0.8;
		for (let k = 0; k < CHANNELS; k++) {
			const toned =
				((sun[k] as number) * (0.62 + 0.3 * light) + (sky[k] as number) * 0.24) * (1 - inked);
			gain[k] = (1 - paper) * toned;
			lift[k] = paper * toned + (ink[k] as number) * inked;
		}
	},
};

/**
 * Parchment: a piece turned from stained wood and waxed. Its rings run round a heart off to one
 * side, so the grain curves over a turned foot and runs long up a neck, with fine pores along it.
 */
const wood: PieceMaterial = {
	linePx: 0,
	shade({ x, y, z, lit, open, glint, facing, sun, sky }, { gain, lift }) {
		const bent = noise(x * 1.7, y * 0.7, z * 1.7) * 0.5;
		const heart = sqrt(squared(x + 0.9 + bent) + squared(z - 0.7) * 0.8) + y * 0.07;
		const ring = heart * 8.5;
		const into = ring - floor(ring);
		// Each ring darkens slowly and ends at once, as late wood does.
		const late = smooth(0.35, 0.94, into) * (1 - smooth(0.94, 1, into));
		const pores = noise(x * 46, y * 5, z * 46) > 0.7 ? 0.13 : 0;
		const tone = 1.1 - 0.4 * late - pores - 0.35 * (1 - open);
		const sunny = 0.12 + lit * (0.5 + 0.5 * open);
		const wax = tight(glint, 3) * 0.1 + cubed(1 - facing) * 0.04;
		for (let k = 0; k < CHANNELS; k++) {
			const sunOf = sun[k] as number;
			const grain = tone * (k === BLUE ? 1 - 0.18 * late : 1);
			gain[k] = grain * (sunOf * sunny + (sky[k] as number) * 0.42 * open);
			lift[k] = sunOf * wax;
		}
	},
};

/**
 * Canvas: a piece painted with a loaded brush. Three flat tones whose edges are ragged with the
 * bristles, cool in the shade and warm in the light, under a heavy line.
 */
const paint: PieceMaterial = {
	linePx: 3.4,
	shade({ lit, open, column, row, sun, sky }, { gain, lift }) {
		// Bristles run down to the right, as the style's strokes do on the land.
		const along = column * 0.8 + row * 0.6;
		const across = row * 0.8 - column * 0.6;
		const bristle = noise(along / 34, across / 2.6, 3) - 0.5;
		const daub = noise(along / 26, across / 11, 9) - 0.5;
		const light = lit * (0.55 + 0.45 * open) + bristle * 0.16 + daub * 0.12;
		// The least of an edge between two tones, so that it is ragged and still not stepped.
		const mid = smooth(0.25, 0.29, light);
		const high = smooth(0.58, 0.62, light);
		const tone = (0.4 + 0.36 * mid + 0.42 * high) * (1 + bristle * 0.3);
		for (let k = 0; k < CHANNELS; k++) {
			const sunOf = sun[k] as number;
			const skyOf = sky[k] as number;
			const cast = mix(mix(skyOf, mix(sunOf, skyOf, 0.45), mid), sunOf, high);
			gain[k] = tone * (0.25 + 0.75 * cast);
			lift[k] = 0.014 * mid + 0.012 * high;
		}
	},
};

/** Every material there is, by id. */
export const PIECE_MATERIALS: Readonly<Record<string, PieceMaterial>> = {
	glaze,
	plate,
	wood,
	paint,
};

/** A material by its id: one this app lacks is glazed clay. */
export function pieceMaterial(id: string): PieceMaterial {
	return Object.hasOwn(PIECE_MATERIALS, id) ? (PIECE_MATERIALS[id] as PieceMaterial) : glaze;
}
