// How the surface is toned, land and water: the reference every backend follows. The screen
// backend runs the same arithmetic in a shader; export and tests run it here.
import { type HeightSource, REALMS, seenGroundY } from './ground';
import type { Bounds, ColorRole, TerrainLook } from './index';
import { layeredNoise, layerSlope, NOISE } from './noise';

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
	hashX: 0x9e3779b1,
	hashY: 0x85ebca77,
	mixA: 0x7feb352d,
	mixB: 0x846ca68b,
	/** Hashes become uniforms in [0, 1) from their top bits: as many as a 32-bit float holds exactly. */
	unitBits: 24,
} as const;
const WORD_BITS = 32;
const UNIT_RANGE = 2 ** GRAIN.unitBits;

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

/** Whether a mound stands, given how densely trees grow where it would: sparse cover keeps few. */
export function moundKept(mound: Mound, density: number): boolean {
	return unit(mound.i, mound.j, GRAIN.saltKeep) < density;
}

/** Whether a mound is one of the trees that stand above the rest in a hot climate. */
export function moundEmergent(mound: Mound): boolean {
	return unit(mound.i, mound.j, GRAIN.saltEmergent) < GRAIN.emergentShare;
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
	/** How wet the ground reads: its wetness, less what its height takes from it. */
	wet: number;
	tint: number;
	canopy: number;
	flat: number;
	edge: number;
	/** The share of the pixel that is land; the rest is water. */
	land: number;
	/** How deep the water is shown: 0 where it has no depth, 1 at full depth and below. */
	depth: number;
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
}

const UNHELD = { realm: 0, band: 0, border: 0 };

const BARE: Omit<
	SurfaceTones,
	'land' | 'depth' | 'coast' | 'ice' | 'iceRim' | 'grain' | 'realm' | 'band' | 'border'
> = {
	shadow: 0,
	highlight: 0,
	wetness: 0,
	cold: 0,
	hot: 0,
	snow: 0,
	wet: 0,
	tint: 0,
	canopy: 0,
	flat: 0,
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
	};
}

/**
 * The dark line a bank lays on its water, this far out from it. `shaded` is 1 where the land
 * stands between the water and the light, -1 where the bank faces it.
 */
function bankLine(look: TerrainLook, offshoreM: number, shaded: number): number {
	const share = look.coast.litShare + (1 - look.coast.litShare) * smooth(HALF + HALF * shaded);
	return share * (1 - smooth(offshoreM / (look.coast.widthM * share)));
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
	const here =
		deep +
		(wandering ? wander * textureAt(x, y, wanderM, pixelM, NOISE.waterAt, NOISE.patchLayers) : 0);
	if (here >= bands + 1) return 1;
	const across =
		Math.abs(bandsDeep(source, look, x + pixelM, y) - deep) +
		Math.abs(bandsDeep(source, look, x, y + pixelM) - deep) +
		(wandering ? (wander * layerSlope(pixelM / wanderM, NOISE.patchLayers) * pixelM) / wanderM : 0);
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
		line: insideM < 0 ? ICE.line * bankLine(look, -insideM, shaded) : 0,
	};
}

/** The water's tones at a point: its depth, the ice on it, and the dark line along its banks. */
function waterTones(
	source: HeightSource,
	look: TerrainLook,
	x: number,
	y: number,
	water: WaterAt,
	pixelM: number,
): Pick<SurfaceTones, 'depth' | 'coast' | 'ice' | 'iceRim'> {
	const depth = depthTone(source, look, x, y, pixelM);
	const { ice, iceRim, line } = iceAt(source, look, x, y, pixelM);
	if (Math.min(water.offshoreM, water.acrossM) >= look.coast.widthM) {
		return { depth, coast: line, ice, iceRim };
	}
	const { light } = look;
	const length = Math.sqrt(
		(water.toLandX * water.toLandX + water.toLandY * water.toLandY) *
			(light.x * light.x + light.y * light.y),
	);
	const shaded = length > 0 ? (water.toLandX * light.x + water.toLandY * light.y) / length : 0;
	// Each bank lays its line; in a narrow stream the two fill it. The ice's edge lays one too.
	return {
		depth,
		coast: Math.max(
			bankLine(look, water.offshoreM, shaded),
			bankLine(look, water.acrossM, -shaded),
			line,
		),
		ice,
		iceRim,
	};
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
	const water =
		wet.share > 0
			? waterTones(source, look, x, y, wet, pixelM)
			: { depth: 0, coast: 0, ice: 0, iceRim: 0 };
	const grain =
		look.grain.strength > 0
			? look.grain.strength *
				textureAt(x, y, look.grain.sizeM, pixelM, NOISE.grainAt, NOISE.grainLayers)
			: 0;
	if (land <= 0) return { ...BARE, land, ...water, grain, ...UNHELD };
	const run = 2 * cell;
	let east =
		((source.heightAt(x + cell, y) - source.heightAt(x - cell, y)) / run) * look.exaggeration;
	let south =
		((source.heightAt(x, y + cell) - source.heightAt(x, y - cell)) / run) * look.exaggeration;

	// Steep ground sheds snow: by the slope of the ground itself, as it is lit.
	const steep = Math.sqrt(east * east + south * south);
	const { ground, snow } = look;
	const warmth = source.warmthAt(x, y, source.heightAt(x, y));
	const cold = 1 - smooth((warmth - ground.coldAt) / (ground.coolAt - ground.coldAt));
	const hot = smooth((warmth - ground.warmAt) / (ground.hotAt - ground.warmAt));
	const density = source.canopyAt(x, y);
	let canopy = 0;
	if (density > 0) {
		const { grainM, relief } = look.canopy;
		const gx = x / grainM;
		const gy = y / grainM;
		const detail = clamp01((GRAIN.fadeFromPixelsPerGrain - pixelM / grainM) / GRAIN.fadeRange);
		const mound = moundAt(gx, gy);
		let cover = 0;
		if (mound.inside > 0 && moundKept(mound, source.canopyAt(mound.x * grainM, mound.y * grainM))) {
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
			const slope = -relief * detail * (crown + (spire - crown) * cold + (broad - crown) * hot);
			east += slope * (gx - mound.x);
			south += slope * (gy - mound.y);
			cover = smooth(mound.inside / GRAIN.rim);
		}
		const grained = GRAIN.groundShare * density + (1 - GRAIN.groundShare) * cover;
		canopy = grained * detail + GRAIN.average * density * (1 - detail);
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
		edge =
			(1 - smooth((here - lowest) / look.edge.widthM)) *
			smooth((last - lowest) / (EDGE.fullFoldOfWidth * look.edge.widthM));
	}
	const { light } = look;
	const lit =
		(light.z - east * light.x - south * light.y) / Math.sqrt(east * east + south * south + 1);
	const tint = smooth(source.heightAt(x, y) / look.tint.fullM);
	const wetness = source.wetnessAt(x, y);
	const shade = clamp01((light.z - lit) / light.z);
	return {
		...realmTones(source, look, x, y, pixelM),
		shadow: shade + look.hardness * shade * (1 - shade),
		highlight: clamp01((lit - light.z) / (1 - light.z)),
		wetness,
		cold,
		hot,
		snow:
			smooth((snow.below - warmth) / snow.band) *
			(1 - snow.shed * smooth((2 * steep) / snow.steepest - 1)),
		wet: wetness * (1 - tint),
		tint,
		canopy,
		flat: source.flatAt(x, y),
		edge,
		land,
		...water,
		grain,
	};
}

/**
 * What a realm lays on its ground at a point: the band of its color inside its edge, and the
 * line where a border runs overland. Both are drawn from how far inside its holder's ground
 * the point lies, their edges softened over one pixel, however the map is magnified.
 */
function realmTones(
	source: HeightSource,
	look: TerrainLook,
	x: number,
	y: number,
	pixelM: number,
): Pick<SurfaceTones, 'realm' | 'band' | 'border'> {
	const { band, bandM, strip, stripM, line } = look.realm;
	const held = source.realmAt(x, y);
	if (!held) return UNHELD;
	const insideM = Math.max(0, held.inside) * source.cellM;
	const colors = Math.min(look.realm.colors.length, REALMS.mostColors);
	const colored = held.color > 0 && held.color <= colors;
	return {
		realm: colored ? held.color : 0,
		band: colored
			? band * smooth(1 - insideM / bandM) + strip * clamp01((stripM - insideM) / pixelM + HALF)
			: 0,
		border: held.overland ? clamp01((line.widthM * HALF - insideM) / pixelM + HALF) : 0,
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
	const wetTone: [number, number, number] = [0, 0, 0];
	const shallow = palette[look.water.shallow];
	const deep = palette[look.water.deep];
	const coast = palette[look.coast.color];
	/**
	 * Tones whose color follows the climate, each set for a pixel's wetness and warmth: from a
	 * dry color to a soaked one, the soaked one a hot climate's in the heat, and all of it a
	 * cold climate's in the cold.
	 */
	const canopy: [number, number, number] = [0, 0, 0];
	const flat: [number, number, number] = [0, 0, 0];
	const byClimate = [look.canopy, look.flat].map((tone, index) => ({
		rgb: index === 0 ? canopy : flat,
		dry: palette[tone.dry],
		wet: palette[tone.color],
		cold: palette[tone.cold],
		hot: palette[tone.hot],
	}));
	const ice = palette[look.ice.color];
	const realms = look.realm.colors.map((role) => palette[role]);
	const border = palette[look.realm.line.color];
	const shade = palette[look.shadow.color];
	const highlight = palette[look.highlight.color];
	// Ground tones first, then the light and shadow that fall on all of them.
	const tones = [
		{ rgb: wetTone, opacity: look.wet.opacity, key: 'wet' },
		{ rgb: palette[look.tint.color], opacity: look.tint.opacity, key: 'tint' },
		{ rgb: flat, opacity: look.flat.opacity, key: 'flat' },
		{ rgb: palette[look.snow.color], opacity: look.snow.opacity, key: 'snow' },
		{ rgb: canopy, opacity: look.canopy.opacity, key: 'canopy' },
		{ rgb: palette[look.shadow.color], opacity: look.shadow.opacity, key: 'shadow' },
		{ rgb: palette[look.highlight.color], opacity: look.highlight.opacity, key: 'highlight' },
		{ rgb: palette[look.edge.color], opacity: look.edge.opacity, key: 'edge' },
	] as const;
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
				for (let channel = 0; channel < wetTone.length; channel++) {
					wetTone[channel] = byWarmth(wetGround, channel, at);
				}
				for (const { rgb, dry, wet, cold, hot } of byClimate) {
					for (let channel = 0; channel < rgb.length; channel++) {
						const soaked = mix(wet[channel] ?? 0, hot[channel] ?? 0, at.hot);
						const mild = mix(dry[channel] ?? 0, soaked, at.wetness);
						rgb[channel] = mix(mild, cold[channel] ?? 0, at.cold);
					}
				}
				for (const tone of tones) {
					const amount = tone.opacity * at[tone.key];
					r = mix(r, tone.rgb[0], amount);
					g = mix(g, tone.rgb[1], amount);
					b = mix(b, tone.rgb[2], amount);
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
							mix(shallow[channel] ?? 0, deep[channel] ?? 0, at.depth),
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
			const speck = 1 + at.grain;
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
