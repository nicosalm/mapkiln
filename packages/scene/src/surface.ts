// How the surface is toned, land and water: the reference every backend follows. The screen
// backend runs the same arithmetic in a shader; export and tests run it here.
import { type HeightSource, REALMS, seenGroundY } from './ground';
import type {
	Bounds,
	ByClimate,
	ColorRole,
	InkedLook,
	StrokeLook,
	TerrainLook,
	Weathering,
} from './index';
import { latticeAt, layeredNoise, layerSlope, NOISE } from './noise';
import { duneSlopeAt, FIELDS, fieldTonesAt, type GroundClimate, NO_FIELDS } from './worked-ground';

export type Rgb = readonly [number, number, number];

const CHANNELS = 4;
const BYTE_MAX = 255;
const HALF = 0.5;

function clamp01(value: number): number {
	return Math.min(1, Math.max(0, value));
}

function smooth(value: number): number {
	const t = clamp01(value);
	return t * t * (3 - 2 * t);
}

// Tree cover is a grain of mounds: one per cell of a world-anchored grid, `grainM` wide,
// each standing somewhere inside its cell. Everything about a mound comes from an integer
// hash of its cell, so the shader and export find the same mound in the same place.

/**
 * The grain's constants. The screen's shader is written from this same table, so the two
 * cannot drift apart.
 */
export const GRAIN = {
	/** A typical mound's radius, in grain cells: neighbors overlap, so a forest reads as one mass. */
	radius: 0.8,
	/** Mounds are this share smaller or larger than typical, each by its own hash. */
	sizeSpread: 0.25,
	/** How far from its cell's center a mound may stand, as a share of the cell. */
	jitter: 0.8,
	/** How steep a mound's flank is midway between its level top and its level rim. */
	pillow: 6,
	/**
	 * In a cold climate a tree is a spire, not a crown: its mound is a cone of this slope from
	 * rim to tip, and its tip is rounded off within this share of its radius.
	 */
	spire: 2.6,
	spireTip: 0.12,
	/**
	 * In a hot climate a tree is a broad crown: level across its top and falling away only
	 * toward its rim, where its flank is this steep. It stands as tall as a mild climate's...
	 */
	broadRim: 6,
	/**
	 * ...but for this share of the trees there, which stand above the rest: round crowns, this
	 * many times as tall as a mild climate's.
	 */
	emergentShare: 0.18,
	emergentHeight: 2.2,
	/**
	 * A tree is of one climate's kind. Where two climates meet, each tree is of one or the other by
	 * its own hash, the share of each as the ground is, and only this share of them are between.
	 */
	kindEase: 0.25,
	/** One tree reads the ground as up to this much wetter or drier than the next: its color strays by that. */
	stray: 0.5,
	/** A tree holds up to this share more or less of the snow than the trees do together. */
	snowStray: 0.25,
	/** A mound's tone reaches full strength this share of the way in from its rim. */
	rim: 0.6,
	/** Between mounds the ground keeps this share of the canopy's tone, so gaps stay part of it. */
	groundShare: 0.7,
	/** Mounds smaller than a pixel cannot be drawn: their detail fades out over this range. */
	fadeFromPixelsPerGrain: 1,
	fadeRange: 0.6,
	/** The tone a faded forest settles to: what its mounds and gaps average. */
	average: 0.9,
	saltX: 0x1f123bb5,
	saltY: 0x5bd1e995,
	saltSize: 0x3c6ef372,
	saltKeep: 0x2545f491,
	saltEmergent: 0x68bc21eb,
	/** A tree's kind and its stray are read this many times finer into the hash that tells how high it stands. */
	kindDigits: 2 ** 8,
	strayDigits: 2 ** 16,
	hashX: 0x9e3779b1,
	hashY: 0x85ebca77,
	mixA: 0x7feb352d,
	mixB: 0x846ca68b,
	/** Hashes become uniforms in [0, 1) from their top bits: as many as a 32-bit float holds exactly. */
	unitBits: 24,
} as const;
const WORD_BITS = 32;
const UNIT_RANGE = 2 ** GRAIN.unitBits;

/** How leaves break up a crown. The shader is written from this same table. */
export const FOLIAGE = {
	/** An outline strays in bends this long, and clumps are this far across, as shares of the grain. */
	bendOfGrain: 0.55,
	clumpOfGrain: 0.3,
	/**
	 * A cold climate's tree keeps its shape as a spire: its outline and its clumps are fainter by
	 * these shares. Under snow its outline is as uneven as any other tree's.
	 */
	smootherInCold: 0.6,
	fainterInCold: 0.5,
	layers: 2,
	/** Where each reads the lattice, once for each axis. */
	bendAt: { x: 7.7, y: 91.3 },
	clumpAt: { x: 23.1, y: 143.9 },
	saltTone: 0x19d699a5,
} as const;

/**
 * How snow lies on a tree that has leaves: on its top and on the side toward the light, with needles
 * showing in the lee. The values keep a forest about as bright up close as it is from afar, where it
 * is one even tone. The shader is written from this same table.
 */
export const SNOWED = {
	/** How much a place counts for being high on the tree, above `middle` (0 at the rim, 1 at the tip), and for facing the light. */
	top: 0.75,
	middle: 0.48,
	toLight: 0.7,
	/** The edge of the snow is broken by clumps this far across, as a share of the grain... */
	clumps: 0.5,
	clumpOfGrain: 0.39,
	clumpAt: 211.3,
	/** ...and by branches that run out from the tip, read from the lattice around a circle of this radius. */
	branches: 0.3,
	branchCircle: 1.8,
	branchAt: 17.1,
	/** Each tree reads its branches this far from the next one's. */
	branchApart: { x: 5.3, y: 3.7 },
	/** Branches start this share of the way out from the tip. */
	branchFrom: 0.45,
	/** The snow goes from none to full over this much. Inked, its edge is crisper. */
	softness: 0.9,
	softnessInked: 0.4,
	/** Where the snow is full there is this many times as much as on a tree without leaves. */
	most: 2,
	/** This share of the snow lies unevenly, and the rest is over the whole tree. */
	uneven: 1,
	unevenInked: 0.7,
	/** Needles hide this share of the snow on the ground under them. */
	needles: 0.75,
	needlesInked: 0.35,
	/** Snow in a tree's own shade is fainter by up to this share. */
	inShade: 0.4,
} as const;

/** How weather wears slopes. The shader is written from this same table. */
export const WORN = {
	/** Gullies are cut at three sizes, each this many times the look's own and this strong. */
	gullySizes: [1.6, 0.9, 0.45],
	gullyDepths: [0.6, 0.75, 0.4],
	/** Gullies in each cell of a size's lattice. */
	perCell: 1.3,
	/** Ground has gullies from this slope up, as it is lit, and has them in full from this one. */
	gulliesFrom: 0.2,
	gulliesFull: 1,
	/** They are deeper in some patches than in others: by this much either way, in patches this many times their size. */
	patchSpread: 0.7,
	patchOfSize: 3,
	/** Gullies are drawn where they are this many pixels apart, and in full this many more on. */
	fromPx: 2.2,
	rangePx: 2.8,
	/** Ground has bumps in full from this slope up, and level ground has none. */
	bumpsFull: 0.45,
	layers: 2,
	bumpAt: { x: 31.7, y: 188.2 },
	patchAt: 11.9,
	saltGully: 0x51ed270b,
} as const;

/** How the light colors a slope turned to it. The shader is written from this same table. */
export const LIT = {
	/** The light takes this much of the hue of what it falls on, and keeps the rest of its own: a lit crown is a lighter green. */
	ownHue: 0.6,
	/** Among snow the light is the snow's color, which its own would stain. It turns this many times as fast as snow gathers. */
	bySnow: 3,
	/** The snow's color is lightened this much of the way to white on a lit slope, or by night none would stand out. */
	glint: 0.35,
} as const;

/**
 * How a silhouette is found. From a point on the ground, look north in small steps: normally
 * the ground there is drawn higher up the page. Where it stops rising and comes back down, the
 * ground has folded out of sight, and the point lies under a silhouette. The shader is written
 * from this same table.
 */
export const EDGE = {
	/** Steps looked north, each this share of a cell. */
	steps: 6,
	stepOfCell: 0.5,
	/** The edge is full where the ground behind drops back by this many edge widths or more. */
	fullFoldOfWidth: 2,
} as const;

/**
 * The inked surface's constants (PLAN D129). The screen's shader is written from this same
 * table.
 */
export const INKED = {
	/** A crown's ink line shows once a tree is this many pixels across, in full this many more on. */
	crownFromPx: 7,
	crownRangePx: 5,
	/**
	 * Hatching is drawn as lines while they stand this many pixels apart or more, and closer as
	 * the tone its lines average, fully so this many pixels nearer: lines finer than the pixels
	 * would shimmer.
	 */
	hatchFromPx: 2.5,
	hatchRangePx: 2,
	/** A hatch line sways over swings this many of its spacings long, along it. */
	hatchSwayAlongSpacings: 40,
	/** Under snow the hatching of trees is this far the tone it averages: enough of its lines show to be ink. */
	evenInSnow: 0.8,
	/** A brush stroke sways over swings this many of its lengths long. */
	swayOfLength: 3,
	/** Layers of detail in a stroke, and in its sway and the paint's patches. */
	strokeLayers: 3,
	slowLayers: 2,
	/** Where in the lattice each of the paint's textures is read, so that no two line up. */
	strokeAt: 3.1,
	turnedAt: 7.9,
	waterBandsAt: 11.7,
	/** Broad patches of paint: warm where this one texture is above zero, cool where it is below. */
	patchAt: 23.3,
	turnAt: 51.3,
	crossAt: 5.3,
} as const;

/** Uniform in [0, 1), from a grain cell and a salt. The shader computes the same bits. */
function unit(i: number, j: number, salt: number): number {
	let h = Math.imul(i, GRAIN.hashX) ^ Math.imul(j, GRAIN.hashY) ^ salt;
	h ^= h >>> 16;
	h = Math.imul(h, GRAIN.mixA);
	h ^= h >>> 15;
	h = Math.imul(h, GRAIN.mixB);
	h ^= h >>> 16;
	return (h >>> (WORD_BITS - GRAIN.unitBits)) / UNIT_RANGE;
}

/**
 * How strongly each size of gully shows where a pixel is this wide, given how far apart the widest
 * are: a gully too narrow for the pixels is not drawn. The same for every pixel of a picture.
 */
export function gullyWeights(gullyM: number, pixelM: number): number[] {
	return WORN.gullySizes.map((size, index) => {
		const apartPx = (gullyM * size) / (WORN.perCell * pixelM);
		return (WORN.gullyDepths[index] ?? 0) * clamp01((apartPx - WORN.fromPx) / WORN.rangePx);
	});
}

/**
 * How the sides of gullies slope across the way the ground falls, about -1 to 1, at a point given in
 * cells of their lattice. Gullies run down the fall, a unit vector, from each corner of the cell the
 * point is in. Each corner has them in a place of their own, and between corners they blend.
 */
function gullySideAt(x: number, y: number, fallX: number, fallY: number): number {
	const i = Math.floor(x);
	const j = Math.floor(y);
	const east = smooth(x - i);
	const south = smooth(y - j);
	let side = 0;
	for (let dj = 0; dj <= 1; dj++) {
		for (let di = 0; di <= 1; di++) {
			const across = (y - j - dj) * fallX - (x - i - di) * fallY;
			const way = across * WORN.perCell + unit(i + di, j + dj, WORN.saltGully);
			const part = way - Math.floor(way);
			// Two parabolas, one for each side of a gully.
			const slope = part < HALF ? 16 * part * (HALF - part) : -16 * (part - HALF) * (1 - part);
			side += (di === 0 ? 1 - east : east) * (dj === 0 ? 1 - south : south) * slope;
		}
	}
	return side;
}

/** What weather adds to a slope at a point: gullies down steep ground, and bumps on all that slopes. */
function wornAt(
	worn: Weathering,
	x: number,
	y: number,
	east: number,
	south: number,
	pixelM: number,
): { east: number; south: number } {
	const added = { east: 0, south: 0 };
	const steep = Math.sqrt(east * east + south * south);
	if (steep <= 0) return added;
	const bumps = worn.bumps * smooth(steep / WORN.bumpsFull);
	const bumpAt = (at: number) => textureAt(x, y, worn.bumpM, pixelM, at, WORN.layers);
	added.east += bumps * bumpAt(WORN.bumpAt.x);
	added.south += bumps * bumpAt(WORN.bumpAt.y);
	const cut = smooth((steep - WORN.gulliesFrom) / (WORN.gulliesFull - WORN.gulliesFrom));
	if (cut <= 0) return added;
	const [fallX, fallY] = [east / steep, south / steep];
	let side = 0;
	gullyWeights(worn.gullyM, pixelM).forEach((weight, index) => {
		const cellM = worn.gullyM * (WORN.gullySizes[index] ?? 1);
		if (weight > 0) side += weight * gullySideAt(x / cellM, y / cellM, fallX, fallY);
	});
	const patch = textureAt(x, y, worn.gullyM * WORN.patchOfSize, pixelM, WORN.patchAt, 1);
	const depth = worn.gullies * cut * side * (1 + WORN.patchSpread * patch);
	added.east -= depth * fallY;
	added.south += depth * fallX;
	return added;
}

export interface Mound {
	/** The grain cell the mound belongs to. */
	i: number;
	j: number;
	/** Where it stands, and its radius, in grain cells. */
	x: number;
	y: number;
	radius: number;
}

/** The mound of a grain cell. */
function moundOf(i: number, j: number): Mound {
	return {
		i,
		j,
		x: i + HALF + GRAIN.jitter * (unit(i, j, GRAIN.saltX) - HALF),
		y: j + HALF + GRAIN.jitter * (unit(i, j, GRAIN.saltY) - HALF),
		radius: GRAIN.radius * (1 + GRAIN.sizeSpread * (2 * unit(i, j, GRAIN.saltSize) - 1)),
	};
}

/**
 * The mound standing highest over a point given in grain cells, and how far inside it the
 * point lies: 1 at its top, 0 at its rim, negative beyond.
 */
export function moundAt(gx: number, gy: number): Mound & { inside: number } {
	const ci = Math.floor(gx);
	const cj = Math.floor(gy);
	let best: Mound | undefined;
	let inside = Number.NEGATIVE_INFINITY;
	for (let dj = -1; dj <= 1; dj++) {
		for (let di = -1; di <= 1; di++) {
			const mound = moundOf(ci + di, cj + dj);
			const over = 1 - ((gx - mound.x) ** 2 + (gy - mound.y) ** 2) / (mound.radius * mound.radius);
			if (over > inside) {
				best = mound;
				inside = over;
			}
		}
	}
	return { ...(best as Mound), inside };
}

/**
 * The mound standing highest over a point among those that stand, where trees grow `density`
 * thickly; none (inside at negative infinity) where none does. An inked crown is outlined, so a
 * point outside every standing mound must not be taken for one inside a mound that does not stand.
 */
function standingMoundAt(
	source: HeightSource,
	gx: number,
	gy: number,
	grainM: number,
	density: number,
): Mound & { inside: number } {
	const ci = Math.floor(gx);
	const cj = Math.floor(gy);
	let best: Mound = moundOf(ci, cj);
	let inside = Number.NEGATIVE_INFINITY;
	for (let dj = -1; dj <= 1; dj++) {
		for (let di = -1; di <= 1; di++) {
			const mound = moundOf(ci + di, cj + dj);
			const over = 1 - ((gx - mound.x) ** 2 + (gy - mound.y) ** 2) / (mound.radius * mound.radius);
			if (over <= inside) continue;
			if (density < 1 && !moundKept(mound, source.canopyAt(mound.x * grainM, mound.y * grainM))) {
				continue;
			}
			best = mound;
			inside = over;
		}
	}
	return { ...best, inside };
}

/** Whether a mound stands, given how densely trees grow where it would: sparse cover keeps few. */
export function moundKept(mound: Mound, density: number): boolean {
	return unit(mound.i, mound.j, GRAIN.saltKeep) < density;
}

/**
 * What a tree is like, from one hash of its mound: `height` tells the trees that stand above the
 * rest, and its finer digits `kind` and `stray` are as good as hashes of their own. Where snow lies
 * every tree is of the cold's kind, so there `kind` tells how much of the snow each holds.
 */
function treeOf({ i, j }: Mound): { height: number; kind: number; stray: number } {
	const height = unit(i, j, GRAIN.saltEmergent);
	return {
		height,
		kind: (height * GRAIN.kindDigits) % 1,
		stray: (height * GRAIN.strayDigits) % 1,
	};
}

/** Whether a mound is one of the trees that stand above the rest in a hot climate. */
export function moundEmergent(mound: Mound): boolean {
	return treeOf(mound).height < GRAIN.emergentShare;
}

/** The climate a tree takes its shape and color by, and how much wetter than the ground (or, below zero, drier) it reads. */
export interface TreeClimate extends GroundClimate {
	stray: number;
}

/** The climate of a mound's own tree: that of one kind, a little wetter or drier. */
export function treeClimate(mound: Mound, { cold, hot, wetness }: GroundClimate): TreeClimate {
	const tree = treeOf(mound);
	const stray = GRAIN.stray * (tree.stray - HALF);
	const kindOf = (share: number) =>
		clamp01((share * (1 + GRAIN.kindEase) - tree.kind) / GRAIN.kindEase);
	return { cold: kindOf(cold), hot: kindOf(hot), wetness: clamp01(wetness + stray), stray };
}

/** How much of the snow a mound's own tree holds, where the trees together hold 1. */
export function treeSnow(mound: Mound): number {
	return 1 + GRAIN.snowStray * (2 * treeOf(mound).kind - 1);
}

/**
 * How much of a tree's snow lies at a point of its crown, given in grain cells, where 1 is as much as
 * lies on a tree without leaves. `clump` is the noise of its clumps there.
 */
function snowOnTreeAt(
	{ light, inked }: TerrainLook,
	mound: Mound & { inside: number },
	gx: number,
	gy: number,
	clump: number,
): number {
	const outX = gx - mound.x;
	const outY = gy - mound.y;
	const out = Math.sqrt(outX * outX + outY * outY);
	const toLight = Math.sqrt(light.x * light.x + light.y * light.y);
	const facing = toLight > 0 ? (outX * light.x + outY * light.y) / (toLight * mound.radius) : 0;
	let branch = 0;
	if (out > 0) {
		const { branchCircle, branchApart, branchAt } = SNOWED;
		const along = latticeAt(
			(outX / out) * branchCircle + mound.i * branchApart.x + branchAt,
			(outY / out) * branchCircle + mound.j * branchApart.y + branchAt,
		);
		branch = (2 * along - 1) * Math.min(1, out / (mound.radius * SNOWED.branchFrom));
	}
	const place =
		SNOWED.top * (mound.inside - SNOWED.middle) +
		SNOWED.toLight * facing +
		SNOWED.clumps * clump +
		SNOWED.branches * branch;
	const uneven = inked ? SNOWED.unevenInked : SNOWED.uneven;
	const softness = inked ? SNOWED.softnessInked : SNOWED.softness;
	return 1 - uneven + uneven * SNOWED.most * smooth(HALF + place / softness);
}

/** How strongly each tone applies at a point of the surface, 0 to 1. */
export interface SurfaceTones {
	shadow: number;
	highlight: number;
	/** How wet the ground is: what tree cover and low ground are colored by. */
	wetness: number;
	/** How far the ground is a cold climate's (1) and not a mild one's (0). */
	cold: number;
	/** How far the ground is a hot climate's (1) and not a mild one's (0). */
	hot: number;
	/** How much snow lies. */
	snow: number;
	/** How much of it the trees hold: the snow under them, where there are trees. */
	snowOnTrees: number;
	/** How far the needles of a tree hide the snow on the ground under it. */
	needles: number;
	/** How far this is among snow: there the light on lit slopes is the snow's color and not its own. */
	snowLit: number;
	/** How wet the ground reads: its wetness, less what its height takes from it. */
	wet: number;
	tint: number;
	canopy: number;
	/** How much lighter this crown is than its kind (or, below zero, darker). */
	crownTone: number;
	/** The climate the trees here are colored by. */
	trees: TreeClimate;
	flat: number;
	/** How far the point is in each kind of field, and in all of them together. */
	inLeaf: number;
	inGrain: number;
	plowed: number;
	grown: number;
	/** How far the point is on the line between two fields. */
	fieldLine: number;
	/** How much lighter this field is than its kind (or, below zero, darker). */
	fieldTone: number;
	/** How far it is sand. */
	sand: number;
	edge: number;
	/** The share of the pixel that is land; the rest is water. */
	land: number;
	/** How deep the water is shown: 0 where it has no depth, 1 at full depth and below. */
	depth: number;
	/** How far the shallows are a cold climate's and how far a hot one's: none in full depth, which is one color everywhere. */
	shallowCold: number;
	shallowHot: number;
	/** The dark line on the water along the shore. */
	coast: number;
	/** How much ice lies on the water. */
	ice: number;
	/** The rim of the ice at its edge: above zero in shade, below zero lit. */
	iceRim: number;
	/** The print's grain: the share by which this point is lighter (or, below zero, darker). */
	grain: number;
	/**
	 * The color of the realm that holds the ground here: its number in the look's list, from 1;
	 * 0 where no one's color lies.
	 */
	realm: number;
	/** How strongly that realm's color lies on its ground here: its band, strongest at its edge. */
	band: number;
	/** The line on an overland border. */
	border: number;
	/** Inked (PLAN D129): the ink lines laid here, of shadow's outline, a forest's edge and a crown. */
	ink: number;
	/** Inked: the hatching laid here. */
	hatch: number;
	/** Inked: how much of the warm paint and of the cool is mixed into the ground. */
	warm: number;
	cool: number;
	/** Inked: the brush strokes here, lighter above zero and darker below. */
	stroke: number;
}

const UNHELD = { realm: 0, band: 0, border: 0 };
const UNINKED = { ink: 0, hatch: 0, warm: 0, cool: 0, stroke: 0 };

const BARE: Omit<
	SurfaceTones,
	| 'land'
	| 'depth'
	| 'shallowCold'
	| 'shallowHot'
	| 'coast'
	| 'ice'
	| 'iceRim'
	| 'grain'
	| 'realm'
	| 'band'
	| 'border'
	| keyof typeof UNINKED
> = {
	shadow: 0,
	highlight: 0,
	wetness: 0,
	cold: 0,
	hot: 0,
	snow: 0,
	snowOnTrees: 0,
	needles: 0,
	snowLit: 0,
	wet: 0,
	tint: 0,
	canopy: 0,
	crownTone: 0,
	trees: { cold: 0, hot: 0, wetness: 0, stray: 0 },
	flat: 0,
	inLeaf: 0,
	inGrain: 0,
	plowed: 0,
	grown: 0,
	fieldLine: 0,
	fieldTone: 0,
	sand: 0,
	edge: 0,
};

/**
 * How the sea and a watercourse join where one runs into the other (the same for lakes). The
 * two are one body of water, and its edge rounds the corner from shore to bank: a mouth opens
 * like a funnel. The screen's shader is written from this same table.
 */
export const MOUTH = {
	/** The corner is rounded over this many times half the water's width... */
	roundOfHalf: 2.5,
	/** ...but no farther than this many cells: as far as a tile knows of the water near it. */
	roundMostCells: 1.5,
} as const;

/**
 * The larger of two distances, rounded where they are within `round` of each other: how far
 * inside the union of two shapes a point lies, and how much of that is the first shape's
 * doing (the rest is the second's).
 */
function union(a: number, b: number, round: number): { inside: number; first: number } {
	const near = round > 0 ? Math.max(0, 1 - Math.abs(a - b) / round) : 0;
	const first = a >= b ? 1 - HALF * near : HALF * near;
	return { inside: Math.max(a, b) + (near * near * round) / 4, first };
}

/**
 * The water at a point. The sea, the lakes and the watercourses running into them are one
 * body of water: where a course opens into the sea, neither's edge runs across the other.
 */
interface WaterAt {
	/** The share of the pixel that is water. */
	share: number;
	/** How far into the water the point lies from its bank, in meters; negative on land. */
	offshoreM: number;
	/** The way the land lies from here (not unit length). */
	toLandX: number;
	toLandY: number;
	/**
	 * In a watercourse, how far the point lies from the bank across the water, which faces the
	 * other way; farther than any line reaches in the sea and in lakes, whose far shores are
	 * too far to matter.
	 */
	acrossM: number;
	/** How far the water is a marsh's own, 0 to 1: a pond or a channel of it, not a river through it. */
	marsh: number;
	/** How far it is a river's own, 0 to 1. */
	river: number;
}

/** What scales a vector to unit length; a vector of no length is left as it is. */
function toUnitLength(x: number, y: number): number {
	const length = Math.sqrt(x * x + y * y);
	return length > 0 ? 1 / length : 0;
}

function waterAt(
	source: HeightSource,
	look: TerrainLook,
	x: number,
	y: number,
	pixelM: number,
): WaterAt {
	const cell = source.cellM;
	const shoreM = source.inlandAt(x, y) * cell;
	const river = source.riverAt(x, y);
	if (!river) {
		// The shore is drawn where the distance crosses zero, softened over one pixel.
		const share = clamp01(-shoreM / pixelM + HALF);
		const lined = share > 0 && -shoreM < look.coast.widthM;
		return {
			share,
			offshoreM: -shoreM,
			// The distance from the shore grows toward the land.
			toLandX: lined ? source.inlandAt(x + cell, y) - source.inlandAt(x - cell, y) : 0,
			toLandY: lined ? source.inlandAt(x, y + cell) - source.inlandAt(x, y - cell) : 0,
			acrossM: Number.POSITIVE_INFINITY,
			marsh: 0,
			river: 0,
		};
	}
	const axisM = river.axis * cell;
	const halfM = river.half * cell;
	const round = Math.min(halfM * MOUTH.roundOfHalf, MOUTH.roundMostCells * cell);
	const { inside, first } = union(halfM - axisM, -shoreM, round);
	// The water's share of a pixel: what lies inside its edge, less what lies beyond a
	// watercourse's other bank, so a stream thinner than a pixel fades instead of flickering.
	const beyond = clamp01((-halfM - axisM) / pixelM + HALF);
	const seaX = source.inlandAt(x + cell, y) - source.inlandAt(x - cell, y);
	const seaY = source.inlandAt(x, y + cell) - source.inlandAt(x, y - cell);
	const toSea = toUnitLength(seaX, seaY);
	return {
		share: Math.max(clamp01(-shoreM / pixelM + HALF), clamp01(inside / pixelM + HALF) - beyond),
		offshoreM: inside,
		toLandX: first * river.awayX + (1 - first) * seaX * toSea,
		toLandY: first * river.awayY + (1 - first) * seaY * toSea,
		// The bank across the water matters only where the water is the course's own.
		acrossM: first >= 1 ? halfM + axisM : Number.POSITIVE_INFINITY,
		marsh: river.marsh ? first : 0,
		river: river.marsh ? 0 : first,
	};
}

/**
 * The dark line a bank lays on its water, this far out from it, where the line reaches
 * `reachM` at its fullest. `shaded` is 1 where the land stands between the water and the light,
 * -1 where the bank faces it.
 */
function bankLine(
	look: TerrainLook,
	reachM: number,
	offshoreM: number,
	shaded: number,
	pixelM: number,
): number {
	const share = look.coast.litShare + (1 - look.coast.litShare) * smooth(HALF + HALF * shaded);
	// Inked, the line is solid and as wide as it reaches, edged over one pixel.
	if (look.inked) return clamp01((reachM * share - offshoreM) / pixelM + HALF);
	return share * (1 - smooth(offshoreM / (reachM * share)));
}

/**
 * Brush strokes at a point, about -1 to 1: noise drawn out along the stroke's way, across which
 * each stroke sways in slow swings.
 */
export function strokeAt(
	x: number,
	y: number,
	stroke: StrokeLook,
	pixelM: number,
	apart: number,
): number {
	const { along, lengthM, widthM } = stroke;
	// Strokes finer than the pixels have no layer to show, and their sway is not read either.
	if (pixelM / widthM >= NOISE.fadeFrom) return 0;
	const u = x * along.x + y * along.y;
	const swingM = lengthM * INKED.swayOfLength;
	const v =
		x * -along.y +
		y * along.x +
		stroke.wobble *
			widthM *
			layeredNoise(
				u / swingM + apart,
				(x * -along.y + y * along.x) / swingM,
				pixelM / swingM,
				INKED.slowLayers,
			);
	return layeredNoise(u / lengthM + apart, v / widthM + apart, pixelM / widthM, INKED.strokeLayers);
}

/**
 * The land's brush strokes: laid one way or turned, as broad patches choose. Only the way chosen
 * is read where the patches choose one alone, as they do away from their seams.
 */
function landStrokeAt(x: number, y: number, paint: InkedLook['paint'], pixelM: number): number {
	if (
		pixelM / paint.stroke.widthM >= NOISE.fadeFrom &&
		pixelM / paint.turned.widthM >= NOISE.fadeFrom
	) {
		return 0;
	}
	const which = smooth(
		HALF +
			paint.turnSharpness *
				textureAt(x, y, paint.turnPatchM, pixelM, INKED.turnAt, INKED.slowLayers),
	);
	if (which <= 0) return strokeAt(x, y, paint.stroke, pixelM, INKED.strokeAt);
	if (which >= 1) return strokeAt(x, y, paint.turned, pixelM, INKED.turnedAt);
	const first = strokeAt(x, y, paint.stroke, pixelM, INKED.strokeAt);
	const turned = strokeAt(x, y, paint.turned, pixelM, INKED.turnedAt);
	return first + (turned - first) * which;
}

/** A value in two steps, each eased over `softness`: `tones[0]` below the first, then each in turn. */
function inSteps(
	value: number,
	steps: readonly [number, number],
	tones: readonly [number, number, number],
	softness: number,
): number {
	return (
		tones[0] +
		(tones[1] - tones[0]) * smooth((value - steps[0]) / softness + HALF) +
		(tones[2] - tones[1]) * smooth((value - steps[1]) / softness + HALF)
	);
}

/**
 * How strongly hatch lines `spacingM` apart cover a point of the page `along` lines that run
 * across `across`, at `weight` of their spacing thick: as the lines where they stand far enough
 * apart to be drawn, and as the tone they average where they do not.
 */
function hatchAt(
	pageX: number,
	pageY: number,
	hatch: InkedLook['hatch'],
	across: { x: number; y: number },
	weight: number,
	apart: number,
	pixelM: number,
): number {
	const { spacingM } = hatch;
	const drawn = clamp01((spacingM / pixelM - INKED.hatchFromPx) / INKED.hatchRangePx);
	const halfM = spacingM * HALF * clamp01(weight);
	// Lines too close to be drawn are their even tone, wherever they would sway.
	if (drawn <= 0) return (2 * halfM) / spacingM;
	const u0 = pageX * across.x + pageY * across.y;
	const v0 = pageX * -across.y + pageY * across.x;
	const swingM = spacingM * hatch.wobbleSpacings;
	const u =
		u0 +
		hatch.wobble *
			spacingM *
			layeredNoise(
				v0 / swingM + apart,
				u0 / (spacingM * INKED.hatchSwayAlongSpacings) + apart,
				pixelM / swingM,
				INKED.slowLayers,
			);
	const fromLineM = Math.abs(u / spacingM - Math.floor(u / spacingM + HALF)) * spacingM;
	const lined = clamp01((halfM - fromLineM) / pixelM + HALF);
	return lined * drawn + ((2 * halfM) / spacingM) * (1 - drawn);
}

/** Noise from the surface's lattice at a world point, in layers that start `sizeM` across. */
function textureAt(
	x: number,
	y: number,
	sizeM: number,
	pixelM: number,
	apart: number,
	layers: number,
): number {
	return layeredNoise(x / sizeM + apart, y / sizeM + apart, pixelM / sizeM, layers);
}

/**
 * How water deepens in bands. The screen's shader is written from this same table.
 */
export const BANDS = {
	/**
	 * The wander never carries a band's edge this many bands from where the depth alone puts
	 * it: water this far past the last band is fully deep without asking how it wanders.
	 */
	wanderWithin: 2,
} as const;

/** How far the water's strokes typically move its bands across a pixel. The shader works it out once a frame. */
export function waterStrokeRate(paint: InkedLook['paint'], pixelM: number): number {
	const pixel = pixelM / paint.water.widthM;
	return paint.waterRagged * layerSlope(pixel, INKED.strokeLayers) * pixel;
}

/** How many bands deep the sea floor puts the water at a point, with no wander. */
function bandsDeep(source: HeightSource, { water }: TerrainLook, x: number, y: number): number {
	return (source.depthAt(x, y) / water.deepAtM) * water.bands;
}

/**
 * How deep the water is shown at a point, from 0 to 1. In bands, each is a level tone, and the
 * step to the next is drawn over about one pixel, however the map is magnified: as wide as
 * the bands change across a pixel, by the depth read at the next pixel each way and by how
 * fast the wander typically moves.
 */
function depthTone(
	source: HeightSource,
	look: TerrainLook,
	x: number,
	y: number,
	pixelM: number,
): number {
	const { bands, wander, wanderM } = look.water;
	if (bands <= 0) return smooth(source.depthAt(x, y) / look.water.deepAtM);
	const deep = bandsDeep(source, look, x, y);
	// Past the last band, and where there is no sea floor to read, the water is fully deep.
	if (!(deep < bands + BANDS.wanderWithin)) return 1;
	const wandering = wander > 0;
	const paint = look.inked?.paint;
	const here =
		deep +
		(wandering ? wander * textureAt(x, y, wanderM, pixelM, NOISE.waterAt, NOISE.patchLayers) : 0) +
		(paint ? paint.waterRagged * strokeAt(x, y, paint.water, pixelM, INKED.waterBandsAt) : 0);
	if (here >= bands + 1) return 1;
	const across =
		Math.abs(bandsDeep(source, look, x + pixelM, y) - deep) +
		Math.abs(bandsDeep(source, look, x, y + pixelM) - deep) +
		(wandering
			? (wander * layerSlope(pixelM / wanderM, NOISE.patchLayers) * pixelM) / wanderM
			: 0) +
		(paint ? waterStrokeRate(paint, pixelM) : 0);
	const level = Math.floor(here);
	const step = across > 0 ? clamp01((here - level - 1) / across + 1) : 0;
	return clamp01((level + step) / bands);
}

/**
 * How ice lies on water. The screen's shader is written from this same table.
 */
export const ICE = {
	/**
	 * Ice forms where it is cold enough, give or take this much warmth from place to place: so
	 * its margin is no line but a belt of floes standing off the sheet and leads opening in it.
	 */
	wander: 0.035,
	/** The wander never reaches this many times its size: beyond the belt, water is open or frozen without asking. */
	reach: 1.5,
	/** Ice is thick here and thin there: where thinnest, this share of it lets the water show. */
	thin: 0.3,
	/** The ice's edge is lit or shaded over this many widths of the coast's line in from it... */
	rimOfLine: 2,
	/** ...by up to this share of the shadow's or the highlight's tone: ice stands low in the water. */
	rim: 0.18,
	/** The dark line its edge lays on the water is this share as strong as a coast's. */
	line: 0.5,
} as const;

const OPEN_WATER = { ice: 0, iceRim: 0, line: 0 };

/**
 * The ice at a point of water: how much lies there, the rim along its edge, and the dark line
 * its edge lays on the water beside it. Water lies at the level of the sea: no height cools it.
 */
function iceAt(
	source: HeightSource,
	look: TerrainLook,
	x: number,
	y: number,
	pixelM: number,
): { ice: number; iceRim: number; line: number } {
	const { ice, coast, light, water } = look;
	if (ice.opacity <= 0) return OPEN_WATER;
	const belt = ICE.wander * ICE.reach;
	const colder = ice.below - source.warmthAt(x, y, 0);
	if (colder < -belt) return OPEN_WATER;
	const wanderAt = (px: number, py: number) =>
		ICE.wander * textureAt(px, py, water.wanderM, pixelM, NOISE.iceAt, NOISE.patchLayers);
	const wander = wanderAt(x, y);
	const thickness = 1 - ICE.thin * clamp01(HALF - (HALF * wander) / ICE.wander);
	if (colder > belt) return { ice: thickness, iceRim: 0, line: 0 };
	// In the belt, ice lies where it is cold enough with the wander counted in. Its edge is one
	// pixel wide, and the way the ice lies from here is the way that grows fastest.
	const here = colder + wander;
	const fieldAt = (px: number, py: number) =>
		ice.below - source.warmthAt(px, py, 0) + wanderAt(px, py);
	const east = fieldAt(x + pixelM, y) - here;
	const south = fieldAt(x, y + pixelM) - here;
	const across = Math.abs(east) + Math.abs(south);
	if (across <= 0) return here > 0 ? { ice: thickness, iceRim: 0, line: 0 } : OPEN_WATER;
	const cover = clamp01(here / across + HALF);
	/** How far inside the ice the point lies, in meters; negative on open water. */
	const insideM = (here / across) * pixelM;
	const span = Math.sqrt((east * east + south * south) * (light.x * light.x + light.y * light.y));
	// 1 where the ice stands between the water and the light, -1 where its edge faces it.
	const shaded = span > 0 ? (east * light.x + south * light.y) / span : 0;
	return {
		ice: cover * thickness,
		iceRim:
			insideM > 0 ? (1 - smooth(insideM / (ICE.rimOfLine * coast.widthM))) * ICE.rim * shaded : 0,
		line: insideM < 0 ? ICE.line * bankLine(look, coast.widthM, -insideM, shaded, pixelM) : 0,
	};
}

type WaterTones = Pick<
	SurfaceTones,
	'depth' | 'shallowCold' | 'shallowHot' | 'coast' | 'ice' | 'iceRim'
>;
const NO_WATER: WaterTones = {
	depth: 0,
	shallowCold: 0,
	shallowHot: 0,
	coast: 0,
	ice: 0,
	iceRim: 0,
};

/** Which climate a warmth makes, as a style tones the ground by it. */
function climateFor({ ground }: TerrainLook, warmth: number): { cold: number; hot: number } {
	return {
		cold: 1 - smooth((warmth - ground.coldAt) / (ground.coolAt - ground.coldAt)),
		hot: smooth((warmth - ground.warmAt) / (ground.hotAt - ground.warmAt)),
	};
}

/** The water's tones at a point: its depth and climate, the ice on it, and the dark line along its banks. */
function waterTones(
	source: HeightSource,
	look: TerrainLook,
	x: number,
	y: number,
	water: WaterAt,
	pixelM: number,
): WaterTones {
	const depth = depthTone(source, look, x, y, pixelM);
	const { ice, iceRim, line } = iceAt(source, look, x, y, pixelM);
	const { cold: shallowCold, hot: shallowHot } = climateFor(look, source.warmthAt(x, y, 0));
	if (Math.min(water.offshoreM, water.acrossM) >= look.coast.widthM) {
		return { depth, shallowCold, shallowHot, coast: line, ice, iceRim };
	}
	const { light } = look;
	const length = Math.sqrt(
		(water.toLandX * water.toLandX + water.toLandY * water.toLandY) *
			(light.x * light.x + light.y * light.y),
	);
	const shaded = length > 0 ? (water.toLandX * light.x + water.toLandY * light.y) / length : 0;
	const { widthM, marshShare = 1, riverShare = 1 } = look.coast;
	const reachM = widthM * (1 - (1 - marshShare) * water.marsh - (1 - riverShare) * water.river);
	// Each bank lays its line; in a narrow stream the two fill it. The ice's edge lays one too.
	return {
		depth,
		shallowCold,
		shallowHot,
		coast: Math.max(
			bankLine(look, reachM, water.offshoreM, shaded, pixelM),
			bankLine(look, reachM, water.acrossM, -shaded, pixelM),
			line,
		),
		ice,
		iceRim,
	};
}

/** How warm the ground is at a point, and which climate that makes it. */
function climateAt(
	source: HeightSource,
	look: TerrainLook,
	x: number,
	y: number,
): TreeClimate & { warmth: number } {
	const warmth = source.warmthAt(x, y, source.heightAt(x, y));
	return { warmth, ...climateFor(look, warmth), wetness: source.wetnessAt(x, y), stray: 0 };
}

export function surfaceTonesAt(
	source: HeightSource,
	look: TerrainLook,
	x: number,
	y: number,
	/** Size of a pixel on the ground, in meters: detail finer than it fades out. */
	pixelM: number,
): SurfaceTones {
	const cell = source.cellM;
	const wet = waterAt(source, look, x, y, pixelM);
	const land = 1 - wet.share;
	const water = wet.share > 0 ? waterTones(source, look, x, y, wet, pixelM) : NO_WATER;
	const grain =
		look.grain.strength > 0
			? look.grain.strength *
				textureAt(x, y, look.grain.sizeM, pixelM, NOISE.grainAt, NOISE.grainLayers)
			: 0;
	const { inked } = look;
	if (land <= 0) {
		const stroke = inked
			? inked.paint.strength *
				inked.paint.waterStrength *
				strokeAt(x, y, inked.paint.water, pixelM, INKED.strokeAt)
			: 0;
		return { ...BARE, land, ...water, grain, ...UNHELD, ...UNINKED, stroke };
	}
	// Inked, the light reads the slope across a few cells, so the ground's small bumps don't catch it.
	const reach = cell * (inked ? inked.slopeCells : 1);
	const slopeAt = (px: number, py: number) => ({
		east:
			((source.heightAt(px + reach, py) - source.heightAt(px - reach, py)) / (2 * reach)) *
			look.exaggeration,
		south:
			((source.heightAt(px, py + reach) - source.heightAt(px, py - reach)) / (2 * reach)) *
			look.exaggeration,
	});
	let { east, south } = slopeAt(x, y);

	// Steep ground sheds snow: by the slope of the ground itself, as it is lit.
	const steep = Math.sqrt(east * east + south * south);
	const { snow } = look;
	const climate = climateAt(source, look, x, y);
	const { warmth, cold, hot, wetness } = climate;
	const fallen = smooth((snow.below - warmth) / snow.band);
	const snowLit = snow.opacity > 0 ? clamp01(LIT.bySnow * fallen) : 0;
	const density = source.canopyAt(x, y);
	// Trees hide the ground they stand on, and how it is worn.
	if (look.weathering && !inked && density < 1) {
		const worn = wornAt(look.weathering, x, y, east, south, pixelM);
		east += (1 - density) * worn.east;
		south += (1 - density) * worn.south;
	}
	const { foliage } = look.canopy;
	let canopy = 0;
	let crownTone = 0;
	let needles = 0;
	let trees: TreeClimate = climate;
	let dusted = 1;
	let ink = 0;
	if (density > 0) {
		const { grainM, relief } = look.canopy;
		const detail = clamp01((GRAIN.fadeFromPixelsPerGrain - pixelM / grainM) / GRAIN.fadeRange);
		const leafAt = (ofGrain: number, at: number) =>
			textureAt(x, y, grainM * ofGrain, pixelM, at, FOLIAGE.layers);
		const strays =
			(foliage?.ragged ?? 0) * (1 - FOLIAGE.smootherInCold * cold * (1 - snowLit)) * detail;
		const strayBy = (at: number) => (strays > 0 ? strays * leafAt(FOLIAGE.bendOfGrain, at) : 0);
		const gx = x / grainM + strayBy(FOLIAGE.bendAt.x);
		const gy = y / grainM + strayBy(FOLIAGE.bendAt.y);
		const mound = inked ? standingMoundAt(source, gx, gy, grainM, density) : moundAt(gx, gy);
		if (inked) ink = forestInk(source, look, inked, x, y, density, pixelM, mound);
		let cover = 0;
		if (
			mound.inside > 0 &&
			(inked || moundKept(mound, source.canopyAt(mound.x * grainM, mound.y * grainM)))
		) {
			// A pillow, level at its top and at its rim, so neighbors meet without a crease: a
			// crown. In a cold climate a spire instead: a cone, as steep at its tip as at its rim.
			// In a hot one a broad crown, level across its top and steep only at its rim, with
			// the trees that stand above the rest as tall round crowns among them.
			const pillow = GRAIN.pillow * mound.inside * (1 - mound.inside);
			const crown = (2 * pillow) / (mound.radius * mound.radius);
			const fromTip = Math.max(GRAIN.spireTip, Math.sqrt(1 - mound.inside));
			const spire = GRAIN.spire / (mound.radius * mound.radius * fromTip);
			const fromTop = 1 - mound.inside;
			const broad = moundEmergent(mound)
				? crown * GRAIN.emergentHeight
				: (GRAIN.broadRim * fromTop * fromTop) / (mound.radius * mound.radius);
			const own = treeClimate(mound, climate);
			const slope =
				-relief * detail * (crown + (spire - crown) * own.cold + (broad - crown) * own.hot);
			east += slope * (gx - mound.x);
			south += slope * (gy - mound.y);
			if (foliage && detail > 0) {
				const clumps = foliage.clumps * (1 - FOLIAGE.fainterInCold * cold) * detail;
				east += clumps * leafAt(FOLIAGE.clumpOfGrain, FOLIAGE.clumpAt.x);
				south += clumps * leafAt(FOLIAGE.clumpOfGrain, FOLIAGE.clumpAt.y);
				crownTone =
					foliage.toneSpread * detail * (2 * unit(mound.i, mound.j, FOLIAGE.saltTone) - 1);
			}
			cover = smooth(mound.inside / GRAIN.rim);
			const hidden = inked ? SNOWED.needlesInked : SNOWED.needles;
			needles = foliage ? hidden * snowLit * cover * detail : 0;
			trees = {
				cold: mix(cold, own.cold, detail),
				hot: mix(hot, own.hot, detail),
				wetness: mix(wetness, own.wetness, detail),
				stray: own.stray * detail,
			};
			const lies =
				foliage && snowLit > 0 && detail > 0
					? snowOnTreeAt(look, mound, gx, gy, leafAt(SNOWED.clumpOfGrain, SNOWED.clumpAt))
					: 1;
			dusted = mix(1, treeSnow(mound) * lies, detail);
		}
		const grained = GRAIN.groundShare * density + (1 - GRAIN.groundShare) * cover;
		canopy = grained * detail + GRAIN.average * density * (1 - detail);
		crownTone *= canopy;
	}

	const farmed = source.fieldsAt(x, y);
	const fields =
		farmed > 0
			? fieldTonesAt(
					x,
					y,
					look.fields,
					pixelM,
					farmed,
					(fx, fy) => source.fieldsAt(fx, fy),
					(fx, fy) => climateAt(source, look, fx, fy),
					unit,
				)
			: NO_FIELDS;
	let fieldTone = fields.tone;
	const { rows } = look.fields;
	if (inked) {
		// The light of an inked look falls in steps, which would turn rows into spots, so rows are painted.
		const toLight = toUnitLength(look.light.x, look.light.y);
		fieldTone -= rows * toLight * (fields.rowEast * look.light.x + fields.rowSouth * look.light.y);
	} else {
		east += rows * fields.rowEast;
		south += rows * fields.rowSouth;
	}
	// Crops take on the color of the ground under them in the cold and in the heat.
	const ownColor = (1 - look.fields.coldCast * cold) * (1 - look.fields.hotCast * hot);
	const sand = source.sandAt(x, y);
	if (sand > 0) {
		const { dunes } = look;
		const slope = dunes.relief * sand * duneSlopeAt(x, y, dunes.lengthM, dunes.wind, pixelM);
		east += slope * dunes.wind.x;
		south += slope * dunes.wind.y;
	}

	// The edge under a silhouette (see EDGE): how near the fold is up the page, and how deep.
	let edge = 0;
	if (look.edge.opacity > 0 && look.liftPerM > 0) {
		const pageOf = (north: number) => y - north - source.heightAt(x, y - north) * look.liftPerM;
		const here = pageOf(0);
		let lowest = here;
		let last = here;
		for (let n = 1; n <= EDGE.steps; n++) {
			last = pageOf(n * EDGE.stepOfCell * cell);
			lowest = Math.min(lowest, last);
		}
		const fold = smooth((last - lowest) / (EDGE.fullFoldOfWidth * look.edge.widthM));
		// Inked, the edge is a solid line, as wide as the fold is deep from `least` of its width, and fading out where the fold is slight.
		edge = inked
			? clamp01(
					(look.edge.widthM * (inked.edge.least + (1 - inked.edge.least) * fold) -
						(here - lowest)) /
						pixelM +
						HALF,
				) * smooth(fold / inked.edge.fadeShare)
			: (1 - smooth((here - lowest) / look.edge.widthM)) * fold;
	}
	const lying = fallen * (1 - snow.shed * smooth((2 * steep) / snow.steepest - 1));
	const { light } = look;
	const lit =
		(light.z - east * light.x - south * light.y) / Math.sqrt(east * east + south * south + 1);
	const tint = rockAt(source, look, x, y);
	const shade = clamp01((light.z - lit) / light.z);
	let shadow = shade + look.hardness * shade * (1 - shade);
	const leavesLit = foliage?.lit ?? 1;
	let highlight = clamp01((lit - light.z) / (1 - light.z)) * (1 - (1 - leavesLit) * canopy);
	let inkedTones = UNINKED;
	if (inked) {
		const { paint } = inked;
		const stroke = landStrokeAt(x, y, paint, pixelM);
		const ragged = paint.ragged * stroke;
		const deep = shadow + ragged;
		shadow = inSteps(deep, inked.light.steps, inked.light.tones, inked.light.softness);
		highlight =
			inked.light.lit *
			smooth((highlight + ragged - inked.light.litFrom) / inked.light.litSoftness + HALF);
		if (density <= 0) ink = outlineInk(look, inked, x, y, pixelM, slopeAt, deep);
		const patch = textureAt(x, y, paint.patchM, pixelM, INKED.patchAt, INKED.slowLayers);
		inkedTones = {
			ink,
			// Half of a spire is in deep shade: hatched under snow, it read as black patches with pale specks.
			hatch: shadowHatch(
				source,
				look,
				inked.hatch,
				x,
				y,
				deep,
				pixelM,
				INKED.evenInSnow * snowLit * canopy,
			),
			warm: Math.max(0, patch),
			cool: Math.max(0, -patch),
			stroke: paint.strength * stroke,
		};
	}
	return {
		...realmTones(source, look, x, y, pixelM),
		...inkedTones,
		shadow,
		highlight,
		wetness,
		cold,
		hot,
		snow: lying,
		snowOnTrees: foliage
			? Math.min(SNOWED.most, lying * canopy * dusted) * (1 - SNOWED.inShade * clamp01(shadow))
			: Math.min(1, lying * canopy * dusted),
		needles,
		snowLit,
		wet: wetness * (1 - tint),
		tint,
		canopy,
		crownTone,
		trees,
		flat: source.flatAt(x, y),
		inLeaf: fields.leaf * ownColor,
		inGrain: fields.grain * ownColor,
		plowed: fields.plowed * ownColor,
		grown: (fields.leaf + fields.grain + fields.plowed) * ownColor,
		fieldLine: fields.line * (1 - (1 - FIELDS.lineInSnow) * lying),
		fieldTone,
		sand: smooth(sand),
		edge,
		land,
		...water,
		grain,
	};
}

/**
 * How far the ground is bare rock: by its height, and where it falls away steeply to a side, as a
 * face, a ridge and a summit do. A valley's floor falls to no side: it keeps its soil. Inked, a
 * steep face is told by its shadow's outline, and bares no more rock than its height does.
 */
function rockAt(
	source: HeightSource,
	{ tint, exaggeration, inked }: TerrainLook,
	x: number,
	y: number,
): number {
	const here = source.heightAt(x, y);
	const high = smooth(here / tint.fullM);
	if (inked || tint.onSteep <= 0) return high;
	const reach = source.cellM;
	const fall = (alongX: number, alongY: number) =>
		(Math.max(
			0,
			here - source.heightAt(x + alongX, y + alongY),
			here - source.heightAt(x - alongX, y - alongY),
		) /
			reach) *
		exaggeration;
	const across = fall(reach, 0);
	const down = fall(0, reach);
	const steep = Math.sqrt(across * across + down * down);
	return high + (1 - high) * tint.onSteep * smooth((2 * steep) / tint.steepest - 1);
}

/** How deep the shadow is at a point, before its steps: as a print shades it, with the paint's raggedness. */
function deepShadeAt(
	look: TerrainLook,
	inked: InkedLook,
	{ east, south }: { east: number; south: number },
	stroke: number,
): number {
	const { light } = look;
	const lit =
		(light.z - east * light.x - south * light.y) / Math.sqrt(east * east + south * south + 1);
	const shade = clamp01((light.z - lit) / light.z);
	return shade + look.hardness * shade * (1 - shade) + inked.paint.ragged * stroke;
}

/**
 * The ink line where shade crosses the light's first step: the outline of a shadow's shape. It
 * is drawn where the step is crossed steeply enough, so gentle ground keeps none.
 */
function outlineInk(
	look: TerrainLook,
	inked: InkedLook,
	x: number,
	y: number,
	pixelM: number,
	slopeAt: (px: number, py: number) => { east: number; south: number },
	deep: number,
): number {
	const { outline } = inked;
	const step = inked.light.steps[0];
	if (Math.abs(deep - step) >= outline.window) return 0;
	const deepAt = (px: number, py: number) =>
		deepShadeAt(look, inked, slopeAt(px, py), landStrokeAt(px, py, inked.paint, pixelM));
	const eastward = (deepAt(x + pixelM, y) - deepAt(x - pixelM, y)) / (2 * pixelM);
	const southward = (deepAt(x, y + pixelM) - deepAt(x, y - pixelM)) / (2 * pixelM);
	const rate = Math.sqrt(eastward * eastward + southward * southward);
	if (!(rate > 0)) return 0;
	const strength = smooth((rate * outline.fadeM - outline.fadeFrom) / outline.fadeFrom);
	const fromM = Math.abs(deep - step) / rate;
	return strength * clamp01((outline.widthM * HALF - fromM) / pixelM + HALF);
}

/**
 * The ink of a forest: a line along its edge, where its cover is the forest line's, fading out
 * as the crowns grow large enough to draw, and the line round each crown, heavy on its shadowed
 * side, as they do.
 */
function forestInk(
	source: HeightSource,
	look: TerrainLook,
	inked: InkedLook,
	x: number,
	y: number,
	density: number,
	pixelM: number,
	mound: Mound & { inside: number },
): number {
	const { grainM } = look.canopy;
	const crowns = clamp01((grainM / pixelM - INKED.crownFromPx) / INKED.crownRangePx);
	let ink = 0;
	if (density < 1 && crowns < 1) {
		const eastward =
			(source.canopyAt(x + pixelM, y) - source.canopyAt(x - pixelM, y)) / (2 * pixelM);
		const southward =
			(source.canopyAt(x, y + pixelM) - source.canopyAt(x, y - pixelM)) / (2 * pixelM);
		const rate = Math.sqrt(eastward * eastward + southward * southward);
		if (rate > 0) {
			const fromM = Math.abs(density - inked.forestLine.at) / rate;
			ink = (1 - crowns) * clamp01((inked.forestLine.widthM * HALF - fromM) / pixelM + HALF);
		}
	}
	if (crowns > 0 && mound.inside > 0) {
		const { light } = look;
		const offX = x / grainM - mound.x;
		const offY = y / grainM - mound.y;
		const off = Math.sqrt(offX * offX + offY * offY);
		const toLight = Math.sqrt(light.x * light.x + light.y * light.y);
		const shaded =
			off > 0 && toLight > 0 ? -(offX * light.x + offY * light.y) / (off * toLight) : 0;
		const { widthM, litShare } = inked.crown;
		const share = litShare + (1 - litShare) * smooth(HALF + HALF * shaded);
		// How far in from the crown's rim, in grain cells: near the rim, about half its radius times how far inside it is.
		const fromRim = mound.inside * mound.radius * HALF;
		const line = clamp01(((widthM * share) / grainM - fromRim) / (pixelM / grainM) + HALF);
		ink = Math.max(ink, crowns * line);
	}
	return ink;
}

/**
 * Hatching where shadow is deep, and crossed where it is deeper, on the page as the ground is drawn
 * there: `even` of the way as the tone it averages, and the rest as lines.
 */
function shadowHatch(
	source: HeightSource,
	look: TerrainLook,
	hatch: InkedLook['hatch'],
	x: number,
	y: number,
	deep: number,
	pixelM: number,
	even: number,
): number {
	const dark = clamp01((deep - hatch.from) / (1 - hatch.from));
	if (dark <= 0) return 0;
	const pageY = y - source.heightAt(x, y) * look.liftPerM;
	const weightOf = (amount: number) =>
		hatch.least + (hatch.most - hatch.least) * smooth(amount / hatch.softness);
	const deeper = clamp01((deep - hatch.crossFrom) / (1 - hatch.crossFrom));
	const first = weightOf(dark);
	const crossed = deeper > 0 ? weightOf(deeper) : 0;
	const tone = Math.max(first, crossed);
	const lines = Math.max(
		hatchAt(x, pageY, hatch, hatch.across, first, 0, pixelM),
		crossed > 0 ? hatchAt(x, pageY, hatch, hatch.crossAcross, crossed, INKED.crossAt, pixelM) : 0,
	);
	return mix(lines, tone, even);
}

/**
 * What a realm lays on its ground at a point: the band of its color inside its edge, drawn from
 * how far inside its holder's ground the point lies, and the line of a border that runs overland,
 * drawn from how far off that border lies. Their edges are softened over one pixel, however the
 * map is magnified.
 */
function realmTones(
	source: HeightSource,
	look: TerrainLook,
	x: number,
	y: number,
	pixelM: number,
): Pick<SurfaceTones, 'realm' | 'band' | 'border'> {
	const { band, bandM, strip, stripM, line } = look.realm;
	const flat = look.inked?.realmBand;
	const held = source.realmAt(x, y);
	if (!held) return UNHELD;
	const insideM = Math.max(0, held.inside) * source.cellM;
	const colors = Math.min(look.realm.colors.length, REALMS.mostColors);
	const colored = held.color > 0 && held.color <= colors;
	return {
		realm: colored ? held.color : 0,
		band: colored
			? (flat
					? flat.strength * clamp01((flat.widthM - insideM) / pixelM + HALF)
					: band * smooth(1 - insideM / bandM)) +
				strip * clamp01((stripM - insideM) / pixelM + HALF)
			: 0,
		border: clamp01((line.widthM * HALF - held.border * source.cellM) / pixelM + HALF),
	};
}

function mix(from: number, to: number, amount: number): number {
	return from + (to - from) * amount;
}

/**
 * The surface as pixels over a rectangle of the page: opaque RGBA, row by row from the
 * north-west. Each pixel shows the nearest ground drawn at its center, or the water there.
 * `rows` asks for some of the picture's rows alone: a picture drawn a few rows at a time is,
 * bit for bit, the picture drawn at once.
 */
export function surfaceRaster(
	source: HeightSource,
	look: TerrainLook,
	palette: Record<ColorRole, Rgb>,
	bounds: Bounds,
	width: number,
	height: number,
	rows: { from: number; to: number } = { from: 0, to: height },
): Uint8Array {
	const pixels = new Uint8Array(width * (rows.to - rows.from) * CHANNELS);
	const paper = palette.paper;
	/** The ground's colors, dry and wet, in a cold, a mild and a hot climate. */
	const dryGround = [palette[look.ground.cold.dry], paper, palette[look.ground.hot.dry]] as const;
	const wetGround = [
		palette[look.ground.cold.wet],
		palette[look.wet.color],
		palette[look.ground.hot.wet],
	] as const;
	/** A climate's ground between cold, mild and hot. */
	const byWarmth = (
		[cold, mild, hot]: readonly [Rgb, Rgb, Rgb],
		channel: number,
		at: { cold: number; hot: number },
	) => mix(mix(mild[channel] ?? 0, cold[channel] ?? 0, at.cold), hot[channel] ?? 0, at.hot);
	const inClimates = ({ cold, hot }: ByClimate, mild: ColorRole) =>
		[palette[cold], palette[mild], palette[hot]] as const;
	const wetTone: [number, number, number] = [0, 0, 0];
	const rock: [number, number, number] = [0, 0, 0];
	const sand: [number, number, number] = [0, 0, 0];
	const byWarmthOf = [
		{ rgb: wetTone, of: wetGround },
		{ rgb: rock, of: inClimates(look.tint, look.tint.color) },
		{ rgb: sand, of: inClimates(look.dunes, look.dunes.color) },
	];
	const shallows = inClimates(look.water, look.water.shallow);
	const deep = palette[look.water.deep];
	const coast = palette[look.coast.color];
	/**
	 * Tones whose color follows the climate, each set for a pixel's wetness and warmth: from a
	 * dry color to a soaked one, the soaked one a hot climate's in the heat, and all of it a
	 * cold climate's in the cold. A cold tree strays from that as far as a mild one from its own.
	 */
	const canopy: [number, number, number] = [0, 0, 0];
	const flat: [number, number, number] = [0, 0, 0];
	/** The crops at a pixel, mixed by their shares. Drawn one over another, the last crop would show the most. */
	const crops: [number, number, number] = [0, 0, 0];
	const [leaf, grain, plowed] = [look.fields.leaf, look.fields.grain, look.fields.plowed].map(
		(role) => palette[role],
	) as [Rgb, Rgb, Rgb];
	const byClimate = [look.canopy, look.flat].map((tone, index) => ({
		rgb: index === 0 ? canopy : flat,
		dry: palette[tone.dry],
		wet: palette[tone.color],
		cold: palette[tone.cold],
		hot: palette[tone.hot],
		climate: index === 0 ? ('trees' as const) : undefined,
	}));
	const snowed = palette[look.snow.color];
	const ice = palette[look.ice.color];
	const realms = look.realm.colors.map((role) => palette[role]);
	const border = palette[look.realm.line.color];
	const shade = palette[look.shadow.color];
	const highlight = palette[look.highlight.color];
	// Ground tones first, then the shadow and the light that fall on all of them, then what lies over both.
	const tones = [
		{ rgb: wetTone, opacity: look.wet.opacity, key: 'wet' },
		{ rgb: rock, opacity: look.tint.opacity, key: 'tint' },
		{ rgb: flat, opacity: look.flat.opacity, key: 'flat' },
		{ rgb: sand, opacity: look.dunes.opacity, key: 'sand' },
		{ rgb: crops, opacity: look.fields.opacity, key: 'grown' },
		{ rgb: palette[look.snow.color], opacity: look.snow.opacity, key: 'snow' },
		{ rgb: palette[look.fields.line], opacity: look.fields.opacity, key: 'fieldLine' },
		{ rgb: canopy, opacity: look.canopy.opacity, key: 'canopy' },
		{ rgb: palette[look.shadow.color], opacity: look.shadow.opacity, key: 'shadow' },
	] as const;
	const tonesOverLight = [
		{
			rgb: palette[look.snow.color],
			opacity: look.snow.opacity * look.snow.onTrees,
			key: 'snowOnTrees',
		},
		{ rgb: palette[look.edge.color], opacity: look.edge.opacity, key: 'edge' },
	] as const;
	const { inked } = look;
	const warmPaint = palette['paint-warm'];
	const coolPaint = palette['paint-cool'];
	/** Inked, every line is in the edge's color. */
	const ink = palette[look.edge.color];
	const pixelW = (bounds.maxX - bounds.minX) / width;
	const pixelH = (bounds.maxY - bounds.minY) / height;
	for (let row = rows.from; row < rows.to; row++) {
		const pageY = bounds.minY + (row + HALF) * pixelH;
		for (let column = 0; column < width; column++) {
			const x = bounds.minX + (column + HALF) * pixelW;
			const y = seenGroundY(source, x, pageY, look.liftPerM);
			const at = surfaceTonesAt(source, look, x, y, pixelW);
			let r = 0;
			let g = 0;
			let b = 0;
			if (at.land > 0) {
				r = byWarmth(dryGround, 0, at);
				g = byWarmth(dryGround, 1, at);
				b = byWarmth(dryGround, 2, at);
				if (inked) {
					// The paint is mixed into the dry ground, under every tone laid over it.
					const warm = inked.paint.warm * at.warm;
					const cool = inked.paint.cool * at.cool;
					r = mix(mix(r, warmPaint[0], warm), coolPaint[0], cool);
					g = mix(mix(g, warmPaint[1], warm), coolPaint[1], cool);
					b = mix(mix(b, warmPaint[2], warm), coolPaint[2], cool);
				}
				for (const { rgb, of } of byWarmthOf) {
					for (let channel = 0; channel < rgb.length; channel++) {
						rgb[channel] = byWarmth(of, channel, at);
					}
				}
				for (const { rgb, dry, wet, cold, hot, climate } of byClimate) {
					const by = climate ? at[climate] : at;
					const stray = climate ? at[climate].cold * at[climate].stray : 0;
					for (let channel = 0; channel < rgb.length; channel++) {
						const soaked = mix(wet[channel] ?? 0, hot[channel] ?? 0, by.hot);
						const parched = dry[channel] ?? 0;
						const mild = mix(parched, soaked, by.wetness);
						rgb[channel] = mix(mild, cold[channel] ?? 0, by.cold) + stray * (soaked - parched);
					}
				}
				if (at.grown > 0) {
					for (let channel = 0; channel < crops.length; channel++) {
						crops[channel] =
							((leaf[channel] ?? 0) * at.inLeaf +
								(grain[channel] ?? 0) * at.inGrain +
								(plowed[channel] ?? 0) * at.plowed) /
							at.grown;
					}
				}
				for (const tone of tones) {
					if (tone.key === 'snow' && at.fieldTone !== 0) {
						const own = 1 + at.fieldTone;
						r *= own;
						g *= own;
						b *= own;
					}
					const toned = tone.opacity * at[tone.key];
					const amount = tone.key === 'canopy' ? toned + (1 - toned) * at.needles : toned;
					r = mix(r, tone.rgb[0], amount);
					g = mix(g, tone.rgb[1], amount);
					b = mix(b, tone.rgb[2], amount);
				}
				const crown = 1 + at.crownTone;
				r *= crown;
				g *= crown;
				b *= crown;
				const light = look.highlight.opacity * at.highlight;
				if (light > 0) {
					const brightest = Math.max(r, g, b, 1);
					const lit = (own: number, channel: number) =>
						mix(
							(highlight[channel] ?? 0) * mix(1, own / brightest, LIT.ownHue),
							mix(snowed[channel] ?? 0, BYTE_MAX, LIT.glint),
							at.snowLit,
						);
					r = mix(r, lit(r, 0), light);
					g = mix(g, lit(g, 1), light);
					b = mix(b, lit(b, 2), light);
				}
				for (const tone of tonesOverLight) {
					const amount = tone.opacity * at[tone.key];
					r = mix(r, tone.rgb[0], amount);
					g = mix(g, tone.rgb[1], amount);
					b = mix(b, tone.rgb[2], amount);
				}
				if (inked) {
					const amount = Math.max(inked.hatch.opacity * at.hatch, inked.lineOpacity * at.ink);
					r = mix(r, ink[0], amount);
					g = mix(g, ink[1], amount);
					b = mix(b, ink[2], amount);
				}
			}
			if (at.land < 1) {
				const shadow = look.coast.opacity * at.coast;
				const frozen = look.ice.opacity * at.ice;
				const wet = 1 - at.land;
				// The ice's rim takes the light's tones: shade where it turns from the light, light where it faces it.
				const rimTone = at.iceRim > 0 ? shade : highlight;
				const rim = Math.abs(at.iceRim);
				/** The water's color in a channel: by depth, under its ice, with the banks' lines over both. */
				const water = (channel: number) =>
					mix(
						mix(
							mix(
								byWarmth(shallows, channel, { cold: at.shallowCold, hot: at.shallowHot }),
								deep[channel] ?? 0,
								at.depth,
							),
							mix(ice[channel] ?? 0, rimTone[channel] ?? 0, rim),
							frozen,
						),
						coast[channel] ?? 0,
						shadow,
					);
				r = mix(r, water(0), wet);
				g = mix(g, water(1), wet);
				b = mix(b, water(2), wet);
			}
			const k = ((row - rows.from) * width + column) * CHANNELS;
			const speck = 1 + at.grain + at.stroke;
			r = Math.min(BYTE_MAX, r * speck);
			g = Math.min(BYTE_MAX, g * speck);
			b = Math.min(BYTE_MAX, b * speck);
			// What people put on the map lies over the finished ground: a realm's band, then the
			// line of an overland border, each on the land's share of the pixel.
			const realm = at.realm > 0 ? realms[at.realm - 1] : undefined;
			if (realm) {
				const banded = at.band * at.land;
				r = mix(r, realm[0], banded);
				g = mix(g, realm[1], banded);
				b = mix(b, realm[2], banded);
			}
			if (at.border > 0) {
				const lined = look.realm.line.opacity * at.border * at.land;
				r = mix(r, border[0], lined);
				g = mix(g, border[1], lined);
				b = mix(b, border[2], lined);
			}
			pixels[k] = Math.round(r);
			pixels[k + 1] = Math.round(g);
			pixels[k + 2] = Math.round(b);
			pixels[k + 3] = BYTE_MAX;
		}
	}
	return pixels;
}
