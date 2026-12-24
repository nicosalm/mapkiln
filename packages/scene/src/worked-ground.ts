// Ground with a pattern of its own (PLAN D147): farmland, a patchwork of fields laid out a
// district at a time, and dunes, ridges of sand across the wind. Both are read at a point from
// the world's own places, so nothing about them depends on a tile or a view. The screen's shader
// is written from the same tables, line for line.
import { latticeAt } from './noise';

const HALF = 0.5;

/** How farmland is laid out. */
export const FIELDS = {
	/** A district's middle is moved by up to this share of a district's size. */
	jitter: 0.8,
	/** Fields are numbered this many to a district each way: more than any holds. */
	perDistrict: 64,
	/** A field is worked where farmland is at least this dense at its middle, so fields stand whole. */
	worked: 0.5,
	/** Farmland thinner than this fades: along a river's bank. */
	thin: 0.3,
	/** The shares of fields in leaf and in grain, by climate. The rest are plowed. */
	mild: { leaf: 0.44, grain: 0.36 },
	cold: { leaf: 0.18, grain: 0.32 },
	hotDry: { leaf: 0.22, grain: 0.5 },
	hotWet: { leaf: 0.7, grain: 0.18 },
	/** How strongly hedges show through snow. */
	hedgeInSnow: 0.45,
	/** Fields fade to what they average as they grow small on the page, before they are too small to be drawn: a few pixels each, they read as noise. */
	fadeFromPixelsPerField: 0.65,
	fadeRange: 0.5,
	saltX: 0x1b873593,
	saltY: 0x52dce729,
	saltTurn: 0x38495ab5,
	saltShift: 0x7ed55d16,
	saltCrop: 0x165667b1,
	/**
	 * A row's fields are this much of the usual length at least, and up to this much more. The
	 * longest field's middle stays within `SURFACE_MARGIN` cells of every point of it, since the
	 * screen reads whether the field is worked there from one tile's samples.
	 */
	shortest: 0.65,
	longer: 0.63,
	saltLength: 0x2f6e2b1b,
	/** A field is up to this share lighter or darker than others of its kind. */
	toneSpread: 0.07,
	saltTone: 0x5a0b9c37,
} as const;

/** How sand lies in dunes. */
export const DUNES = {
	/** A dune climbs from the wind over this share of its length, and falls away over the rest. */
	windward: 0.64,
	/** Crests bend by up to this many dunes, in bends this many dunes long, and by half as much again more finely. */
	bend: 1.2,
	bendLength: 4.5,
	finer: 2.7,
	finerShare: 0.42,
	/**
	 * A crest runs only so far: dunes rise and die away in patches this many dunes across, gone
	 * where the lattice is this low and full where it is this much higher.
	 */
	patchLength: 2.4,
	goneBelow: 0.22,
	fullOver: 0.45,
	/** Where in the lattice the bends and the patches are read. */
	bendAt: 41.3,
	finerAt: 13.9,
	patchAt: 77.1,
	fadeFromPixelsPerDune: 0.5,
	fadeRange: 0.35,
	/** What makes the climb over a stretch come to the whole of it, from a slope level at either end. */
	climb: 6,
} as const;

export interface FieldsLayout {
	/** How far across a district is, whose fields all lie one way. */
	districtM: number;
	longM: number;
	shortM: number;
	hedgeM: number;
}

/** The climate at a point, as a style tones the ground by it. All values run from 0 to 1. */
export interface GroundClimate {
	cold: number;
	hot: number;
	wetness: number;
}

/** The shares of fields in leaf and in grain in a climate. */
export function cropShares({ cold, hot, wetness }: GroundClimate): { leaf: number; grain: number } {
	const mixed = (crop: 'leaf' | 'grain') => {
		const cool = FIELDS.mild[crop] + (FIELDS.cold[crop] - FIELDS.mild[crop]) * cold;
		const warm = FIELDS.hotDry[crop] + (FIELDS.hotWet[crop] - FIELDS.hotDry[crop]) * wetness;
		return cool + (warm - cool) * hot;
	};
	return { leaf: mixed('leaf'), grain: mixed('grain') };
}

/** How far a point is in each kind of field, and on a hedge. */
export interface FieldTones {
	leaf: number;
	grain: number;
	plowed: number;
	hedge: number;
	/** How much lighter this field is than others of its kind; below zero, darker. */
	tone: number;
}

export const NO_FIELDS: FieldTones = { leaf: 0, grain: 0, plowed: 0, hedge: 0, tone: 0 };

function clamp01(value: number): number {
	return Math.min(1, Math.max(0, value));
}

function smooth(value: number): number {
	const t = clamp01(value);
	return t * t * (3 - 2 * t);
}

/** The fields at a point: which it is in, whether that is worked, and how near a hedge. */
export function fieldTonesAt(
	x: number,
	y: number,
	layout: FieldsLayout,
	pixelM: number,
	/** How dense farmland is here, and at a field's middle. */
	density: number,
	densityAt: (x: number, y: number) => number,
	/** The climate at a point: a whole field grows what suits the climate at its middle. */
	climateAt: (x: number, y: number) => GroundClimate,
	unit: (i: number, j: number, salt: number) => number,
): FieldTones {
	const { districtM, longM, shortM, hedgeM } = layout;
	const here = density * smooth(density / FIELDS.thin);
	const detail = clamp01((FIELDS.fadeFromPixelsPerField - pixelM / shortM) / FIELDS.fadeRange);
	const far = here * (1 - detail);
	const shares = cropShares(climateAt(x, y));
	const averaged = {
		leaf: far * shares.leaf,
		grain: far * shares.grain,
		plowed: far * (1 - shares.leaf - shares.grain),
		hedge: 0,
		tone: 0,
	};
	if (detail <= 0) return averaged;
	const px = x / districtM;
	const py = y / districtM;
	const ci = Math.floor(px);
	const cj = Math.floor(py);
	// The district whose middle is nearest, and the next: fields end halfway between the two.
	let i = ci;
	let j = cj;
	let atX = 0;
	let atY = 0;
	let nextX = 0;
	let nextY = 0;
	let least = Number.POSITIVE_INFINITY;
	let second = Number.POSITIVE_INFINITY;
	for (let dj = -1; dj <= 1; dj++) {
		for (let di = -1; di <= 1; di++) {
			const mx = ci + di + HALF + FIELDS.jitter * (unit(ci + di, cj + dj, FIELDS.saltX) - HALF);
			const my = cj + dj + HALF + FIELDS.jitter * (unit(ci + di, cj + dj, FIELDS.saltY) - HALF);
			const away = (px - mx) * (px - mx) + (py - my) * (py - my);
			if (away < least) {
				second = least;
				nextX = atX;
				nextY = atY;
				least = away;
				atX = mx;
				atY = my;
				i = ci + di;
				j = cj + dj;
			} else if (away < second) {
				second = away;
				nextX = mx;
				nextY = my;
			}
		}
	}
	const apart = Math.sqrt((nextX - atX) * (nextX - atX) + (nextY - atY) * (nextY - atY));
	const borderM = ((second - least) / (2 * apart)) * districtM;
	// The district's fields all lie one way, some other than its neighbors'.
	const turn = 2 * unit(i, j, FIELDS.saltTurn) - 1;
	const run = Math.sqrt(1 + turn * turn);
	const alongX = 1 / run;
	const alongY = turn / run;
	const fromX = (px - atX) * districtM;
	const fromY = (py - atY) * districtM;
	const v = (fromY * alongX - fromX * alongY) / shortM;
	const row = Math.floor(v);
	const shift = unit(i * FIELDS.perDistrict + row, j, FIELDS.saltShift);
	const lengthM =
		longM *
		(FIELDS.shortest + FIELDS.longer * unit(i * FIELDS.perDistrict + row, j, FIELDS.saltLength));
	const u = (fromX * alongX + fromY * alongY) / lengthM + shift;
	const column = Math.floor(u);
	const midU = (column + HALF - shift) * lengthM;
	const midV = (row + HALF) * shortM;
	const midX = atX * districtM + alongX * midU - alongY * midV;
	const midY = atY * districtM + alongY * midU + alongX * midV;
	if (densityAt(midX, midY) < FIELDS.worked) return averaged;
	const edgeM = Math.min(
		Math.min(u - column, column + 1 - u) * lengthM,
		Math.min(v - row, row + 1 - v) * shortM,
		borderM,
	);
	const crop = unit(i * FIELDS.perDistrict + column, j * FIELDS.perDistrict + row, FIELDS.saltCrop);
	const near = smooth(density / FIELDS.thin) * detail;
	const { leaf, grain } = cropShares(climateAt(midX, midY));
	const inLeaf = crop < leaf;
	const inGrain = !inLeaf && crop < leaf + grain;
	return {
		leaf: averaged.leaf + (inLeaf ? near : 0),
		grain: averaged.grain + (inGrain ? near : 0),
		plowed: averaged.plowed + (inLeaf || inGrain ? 0 : near),
		hedge: near * clamp01((hedgeM * HALF - edgeM) / pixelM + HALF),
		tone:
			near *
			FIELDS.toneSpread *
			(2 * unit(i * FIELDS.perDistrict + column, j * FIELDS.perDistrict + row, FIELDS.saltTone) -
				1),
	};
}

/** How steeply a dune climbs with the wind at a point, for dunes a unit high and a unit long: falling where it is negative. */
export function duneSlopeAt(
	x: number,
	y: number,
	lengthM: number,
	/** The way the wind blows over the map, as a unit vector. */
	wind: { x: number; y: number },
	pixelM: number,
): number {
	const detail = clamp01((DUNES.fadeFromPixelsPerDune - pixelM / lengthM) / DUNES.fadeRange);
	if (detail <= 0) return 0;
	const qx = x / lengthM;
	const qy = y / lengthM;
	const swung = (scale: number, at: number) =>
		2 * latticeAt((qx / DUNES.bendLength) * scale + at, (qy / DUNES.bendLength) * scale + at) - 1;
	const bent =
		DUNES.bend * (swung(1, DUNES.bendAt) + DUNES.finerShare * swung(DUNES.finer, DUNES.finerAt));
	const s = qx * wind.x + qy * wind.y + bent;
	const way = s - Math.floor(s);
	const { windward } = DUNES;
	const rising = way < windward;
	const part = rising ? way / windward : (way - windward) / (1 - windward);
	const slope = (DUNES.climb * part * (1 - part)) / (rising ? windward : windward - 1);
	const patch = latticeAt(
		qx / DUNES.patchLength + DUNES.patchAt,
		qy / DUNES.patchLength + DUNES.patchAt,
	);
	const stands = smooth((patch - DUNES.goneBelow) / DUNES.fullOver);
	return slope * stands * detail;
}
