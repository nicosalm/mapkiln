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
	/** Which way it faces. */
	nx: number;
	ny: number;
	nz: number;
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
	color: Rgb;
	/** The light's color, the sky's, and the ink lines are drawn in. */
	sun: Rgb;
	sky: Rgb;
	ink: Rgb;
}

export interface PieceMaterial {
	/** How wide the ink line round the piece is, in pixels of its picture, and along the folds within; none at 0. */
	linePx: number;
	at(point: Point): Rgb;
}

const { abs, floor, max, min, sqrt } = Math;
const clamp01 = (value: number) => min(1, max(0, value));
const smooth = (from: number, to: number, value: number) => {
	const t = clamp01((value - from) / (to - from));
	return t * t * (3 - 2 * t);
};

/** A number from 0 to 1 that a cell of a lattice always has. */
function hash(i: number, j: number, k: number): number {
	let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1440662683);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise from 0 to 1, a cell of it one unit across. */
function noise(x: number, y: number, z: number): number {
	const [i, j, k] = [floor(x), floor(y), floor(z)];
	const [u, v, w] = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t)) as [
		number,
		number,
		number,
	];
	const along = (dj: number, dk: number) => {
		const a = hash(i, j + dj, k + dk);
		return a + (hash(i + 1, j + dj, k + dk) - a) * u;
	};
	const across = (dk: number) => {
		const a = along(0, dk);
		return a + (along(1, dk) - a) * v;
	};
	const a = across(0);
	return a + (across(1) - a) * w;
}

/** How deep a point lies in a round speck: a cell of the lattice in five has one, somewhere in it. */
function speckAt(x: number, y: number, z: number): number {
	const [i, j, k] = [floor(x), floor(y), floor(z)];
	if (hash(i, j, k) > 0.2) return 0;
	const middle = (salt: number) => 0.3 + 0.4 * hash(i + salt, j - salt, k + 3 * salt);
	const away = sqrt(
		(x - i - middle(17)) ** 2 + (y - j - middle(29)) ** 2 + (z - k - middle(41)) ** 2,
	);
	return 1 - smooth(0.1, 0.26, away);
}

const each = (use: (channel: 0 | 1 | 2) => number): Rgb => [use(0), use(1), use(2)];
const blend = (a: Rgb, b: Rgb, share: number): Rgb => each((k) => a[k] + (b[k] - a[k]) * share);
/** A color under the sun and the sky, each this strong. */
const under = (color: Rgb, { sun, sky }: Point, sunny: number, skylit: number): Rgb =>
	each((k) => color[k] * (sun[k] * sunny + sky[k] * skylit));
const plus = (color: Rgb, light: Rgb, strength: number): Rgb =>
	each((k) => color[k] + light[k] * strength);
/** A high power, for how tight a highlight is, by squaring. */
function tight(value: number, doublings: number): number {
	let result = value;
	for (let i = 0; i < doublings; i++) result *= result;
	return result;
}

/**
 * Atlas: fired clay under a clear glaze. The glaze pools darker in the creases and breaks pale
 * along the edges, is speckled with iron, and holds a hard highlight and a broad soft one.
 */
const glaze: PieceMaterial = {
	linePx: 0,
	at(point) {
		const { x, y, z, lit, open, facing, glint } = point;
		const pooled = 1 - open;
		const cloud = noise(x * 5, y * 5, z * 5) - 0.5;
		// Iron in the clay comes through as round specks, few and soft-edged.
		const speck = speckAt(x * 11, y * 11, z * 11) * 0.2;
		const depth = 1 - 0.42 * pooled + 0.16 * cloud - speck * (1 - pooled);
		const breaking = smooth(0.93, 1, open) * smooth(0.75, 0.25, facing) * 0.16;
		const clay = blend(
			each((k) => point.color[k] * depth),
			[0.9, 0.83, 0.72],
			breaking,
		);
		const shaded = under(clay, point, 0.1 + 1.05 * lit * (0.45 + 0.55 * open), 0.5 * open);
		const rim = (1 - facing) ** 3 * 0.16 * open;
		return plus(
			plus(shaded, point.sun, tight(glint, 5) * 0.62 + tight(glint, 2) * 0.1),
			point.sky,
			rim,
		);
	},
};

/** How far apart engraved lines run, in pixels of the picture, and what of that the ink takes at its most. */
const HATCH_PX = 5;
/**
 * Ink: an engraving of the piece. Paper where the light falls, a flat tint of its color, and its
 * shade hatched in ink: lines one way in the half shade, and a second set across them in the deep.
 */
const plate: PieceMaterial = {
	linePx: 2.4,
	at(point) {
		const { lit, open, column, row, color, ink } = point;
		const light = lit * (0.5 + 0.5 * open);
		const shade = 1 - light;
		const paper = blend(color, [1, 1, 1], smooth(0.62, 0.9, light) * 0.2);
		const toned = under(paper, point, 0.62 + 0.3 * light, 0.24);
		/** How much of a set of lines running one way is ink here. */
		const lines = (across: number, from: number, full: number) => {
			const width = smooth(from, full, shade) * 0.5;
			const off = abs(((((across / HATCH_PX) % 1) + 1) % 1) - 0.5) * 2;
			return width <= 0 ? 0 : smooth(1 - width - 0.2, 1 - width + 0.2, off);
		};
		const hatched = max(lines(column + row, 0.42, 1), lines(column - row, 0.72, 1.12));
		return blend(toned, ink, hatched * 0.8);
	},
};

/**
 * Parchment: a piece turned from stained wood and waxed. Its rings run round a heart off to one
 * side, so the grain curves over a turned foot and runs long up a neck, with fine pores along it.
 */
const wood: PieceMaterial = {
	linePx: 0,
	at(point) {
		const { x, y, z, lit, open, glint, facing } = point;
		const bent = noise(x * 1.7, y * 0.7, z * 1.7) * 0.5;
		const heart = sqrt((x + 0.9 + bent) ** 2 + (z - 0.7) ** 2 * 0.8) + y * 0.07;
		const ring = heart * 8.5;
		const into = ring - floor(ring);
		// Each ring darkens slowly and ends at once, as late wood does.
		const late = smooth(0.35, 0.94, into) * (1 - smooth(0.94, 1, into));
		const pores = noise(x * 46, y * 5, z * 46) > 0.7 ? 0.13 : 0;
		const tone = 1.1 - 0.4 * late - pores - 0.35 * (1 - open);
		const grain = each((k) => point.color[k] * tone * (k === 2 ? 1 - 0.18 * late : 1));
		const shaded = under(grain, point, 0.12 + lit * (0.5 + 0.5 * open), 0.42 * open);
		return plus(shaded, point.sun, tight(glint, 3) * 0.1 + (1 - facing) ** 3 * 0.04);
	},
};

/**
 * Canvas: a piece painted with a loaded brush. Three flat tones whose edges are ragged with the
 * bristles, cool in the shade and warm in the light, under a heavy line.
 */
const paint: PieceMaterial = {
	linePx: 3.4,
	at(point) {
		const { lit, open, column, row, color, sun, sky } = point;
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
		const cast = blend(blend(sky, blend(sun, sky, 0.45), mid), sun, high);
		return each((k) => color[k] * tone * (0.25 + 0.75 * cast[k]) + 0.014 * mid + 0.012 * high);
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
