// Ground with a pattern of its own (PLAN D147): farmland, a patchwork of fields laid out a
// district at a time, and dunes, ridges of sand across the wind. Both are read at a point from
// the world's own places, so nothing about them depends on a tile or a view. The screen's shader
// is written from the same tables, line for line.
import { latticeAt } from './noise';

const HALF = 0.5;

/** How farmland is laid out. The shader is written from the same table. */
export const FIELDS = {
	/** A field is worked if farmland is at least this dense at its middle, so a field is drawn whole or not at all. */
	worked: 0.5,
	/** Farmland thinner than this fades out, as it does along a river. */
	thin: 0.3,
	/**
	 * Fields that are only a few pixels wide look like noise, so they fade to their average color.
	 * They are gone when a pixel covers this share of the largest field, and drawn in full when it
	 * covers `fadeRange` less.
	 */
	fadeFromPixelsPerField: 0.25,
	fadeRange: 0.19,

	/** The middle of a district can be moved by this share of a district's size. */
	jitter: 0.8,
	/** The lines between fields bend. They move by up to `stray` in bends `bend` long, both as shares of the largest field. */
	stray: 0.04,
	bend: 0.76,
	bendAt: { x: 19.3, y: 151.7 },
	/**
	 * A district is cut in two, and each part is cut again, until every part is a field. The first
	 * part is a square that extends this many districts from the middle, which covers the whole
	 * district however far it reaches. `mostCuts` is enough to make every part small enough.
	 */
	reach: 1.28,
	mostCuts: 14,
	/** A part is cut across its length if it is more than this many times as long as it is wide, and along it if not. */
	longer: 1.7,
	/** A cut falls at a random place within this share of the side, around its middle. */
	uneven: 0.4,
	/** The share of parts that stay whole once they are small enough to be a field. The rest are cut once more. */
	whole: 0.9,
	/** A field is never cut across a side that is shorter than this share of the largest field. */
	shortest: 0.58,
	/** Strips and corners narrower than this share of the largest field are left as grass. */
	verge: 0.09,
	/** Keeps the distance to a side finite when the direction is almost parallel to it. */
	leastRate: 1e-4,

	/** The shares of fields in leaf and in grain, by climate. The rest are plowed. */
	mild: { leaf: 0.44, grain: 0.36 },
	cold: { leaf: 0.18, grain: 0.32 },
	hotDry: { leaf: 0.22, grain: 0.5 },
	hotWet: { leaf: 0.7, grain: 0.18 },
	/** Each district grows only this share of the range of crops, so neighboring fields are often alike. */
	variety: 0.65,
	/** A field is a blend of two crops if it is within this share of the next kind. */
	ripening: 0.12,
	/** Fields of one kind are up to this share lighter or darker than each other. */
	toneSpread: 0.07,

	/** The lines between fields are drawn in full when they are at least this many pixels wide, and get fainter as they get narrower. */
	lineFullPx: 0.45,
	/** How strongly the lines between fields show through snow. */
	lineInSnow: 0.45,

	/** The share of fields whose rows run across the field and not along it. */
	turned: 0.25,
	/** How strongly the rows of each kind of field show. */
	rowsIn: { leaf: 0.65, grain: 0.38, plowed: 1 },
	/** Rows start to show when they are this many pixels apart, and show in full `rowsRangePx` later. */
	rowsFromPx: 2.4,
	rowsRangePx: 1.6,
	/** Rows fade out this close to the edge of a field, as a share of the distance between rows. */
	headland: 0.3,

	saltMiddle: 0x1b873593,
	saltDistrict: 0x38495ab5,
	saltCut: 0x2f6e2b1b,
	saltField: 0x165667b1,
	/** The most parts a district can be numbered into. */
	perDistrict: 2 ** 15,
	/** One hash gives several random values. Multiplying it by one of these and dropping the whole part gives another. */
	secondDigits: 2 ** 8,
	halfDigits: 2 ** 12,
	thirdDigits: 2 ** 16,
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
	/** The longest a field can be, from corner to corner. */
	largestM: number;
	/** The width of the lines between fields. */
	lineM: number;
	/** The distance between rows of crops, or between furrows. */
	rowM: number;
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

/** The farmland at a point. */
export interface FieldTones {
	leaf: number;
	grain: number;
	plowed: number;
	/** How much lighter this field is than others of its kind; below zero, darker. */
	tone: number;
	/** The line between two fields. */
	line: number;
	/** The slope of rows and furrows, for a look whose `rows` is 1. */
	rowEast: number;
	rowSouth: number;
}

export const NO_FIELDS: FieldTones = {
	leaf: 0,
	grain: 0,
	plowed: 0,
	tone: 0,
	line: 0,
	rowEast: 0,
	rowSouth: 0,
};

/** Uniform in [0, 1), from two whole numbers and a salt. */
type Unit = (i: number, j: number, salt: number) => number;

function clamp01(value: number): number {
	return Math.min(1, Math.max(0, value));
}

function smooth(value: number): number {
	const t = clamp01(value);
	return t * t * (3 - 2 * t);
}

/** The district a point is in, and the point's place in it. */
interface District {
	i: number;
	j: number;
	/** Its middle, in the world. */
	middleX: number;
	middleY: number;
	/** The direction of its fields, as a unit vector. */
	alongX: number;
	alongY: number;
	/** Where the point is from the middle, along that direction and across it. */
	along: number;
	across: number;
	/** The distance to the district's border, and the direction to it as a unit vector. */
	borderM: number;
	outAlong: number;
	outAcross: number;
	/** Where the district's part of the range of crops begins, from 0 to 1. */
	crops: number;
}

function districtAt(x: number, y: number, layout: FieldsLayout, unit: Unit): District {
	const { districtM, largestM } = layout;
	const bendM = FIELDS.bend * largestM;
	const strayAt = (at: number) =>
		FIELDS.stray * largestM * (2 * latticeAt(x / bendM + at, y / bendM + at) - 1);
	const px = (x + strayAt(FIELDS.bendAt.x)) / districtM;
	const py = (y + strayAt(FIELDS.bendAt.y)) / districtM;
	const ci = Math.floor(px);
	const cj = Math.floor(py);
	// Find the nearest middle and the second nearest. The border is halfway between them.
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
			const own = unit(ci + di, cj + dj, FIELDS.saltMiddle);
			const mx = ci + di + HALF + FIELDS.jitter * (own - HALF);
			const my = cj + dj + HALF + FIELDS.jitter * (((own * FIELDS.halfDigits) % 1) - HALF);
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
	const own = unit(i, j, FIELDS.saltDistrict);
	const turn = 2 * own - 1;
	const run = Math.sqrt(1 + turn * turn);
	const alongX = 1 / run;
	const alongY = turn / run;
	const fromX = (px - atX) * districtM;
	const fromY = (py - atY) * districtM;
	const toNextX = nextX - atX;
	const toNextY = nextY - atY;
	const apart = Math.sqrt(toNextX * toNextX + toNextY * toNextY);
	return {
		i,
		j,
		middleX: atX * districtM,
		middleY: atY * districtM,
		alongX,
		alongY,
		along: fromX * alongX + fromY * alongY,
		across: fromY * alongX - fromX * alongY,
		borderM: ((second - least) / (2 * apart)) * districtM,
		outAlong: (toNextX * alongX + toNextY * alongY) / apart,
		outAcross: (toNextY * alongX - toNextX * alongY) / apart,
		crops: (own * FIELDS.secondDigits) % 1,
	};
}

/** A field, as a rectangle in its district. */
interface Field {
	/** The field's number in its district. */
	part: number;
	alongFrom: number;
	alongTo: number;
	acrossFrom: number;
	acrossTo: number;
}

/** Finds the field a point is in by cutting its district in two, and then the part that holds the point, until that part is a field. */
function fieldAt(district: District, layout: FieldsLayout, unit: Unit): Field {
	const { largestM } = layout;
	const reachM = FIELDS.reach * layout.districtM;
	let [alongFrom, alongTo, acrossFrom, acrossTo] = [-reachM, reachM, -reachM, reachM];
	let part = 1;
	for (let cut = 0; cut < FIELDS.mostCuts; cut++) {
		const long = alongTo - alongFrom;
		const wide = acrossTo - acrossFrom;
		const own = unit(district.i * FIELDS.perDistrict + part, district.j, FIELDS.saltCut);
		const isAcross = long > wide * FIELDS.longer;
		if (long * long + wide * wide <= largestM * largestM) {
			const short = (isAcross ? long / FIELDS.longer : wide) < FIELDS.shortest * largestM;
			if (short || (own * FIELDS.secondDigits) % 1 < FIELDS.whole) break;
		}
		const share = HALF + FIELDS.uneven * (own - HALF);
		part *= 2;
		if (isAcross) {
			const at = alongFrom + long * share;
			if (district.along < at) {
				alongTo = at;
			} else {
				alongFrom = at;
				part += 1;
			}
		} else {
			const at = acrossFrom + wide * share;
			if (district.across < at) {
				acrossTo = at;
			} else {
				acrossFrom = at;
				part += 1;
			}
		}
	}
	return { part, alongFrom, alongTo, acrossFrom, acrossTo };
}

/** Reads the farmland at a point: its field and crop, and any line or row there. */
export function fieldTonesAt(
	x: number,
	y: number,
	layout: FieldsLayout,
	pixelM: number,
	/** The density of farmland here, and a way to read it at the middle of a field. */
	density: number,
	densityAt: (x: number, y: number) => number,
	/** Reads the climate. A field grows one crop, which suits the climate at its middle. */
	climateAt: (x: number, y: number) => GroundClimate,
	unit: Unit,
): FieldTones {
	const { largestM, lineM, rowM } = layout;
	const thin = smooth(density / FIELDS.thin);
	const detail = clamp01((FIELDS.fadeFromPixelsPerField - pixelM / largestM) / FIELDS.fadeRange);
	const around = cropShares(climateAt(x, y));
	const bare = 1 - around.leaf - around.grain;
	const far = density * thin * (1 - detail);
	const averaged = {
		...NO_FIELDS,
		leaf: far * around.leaf,
		grain: far * around.grain,
		plowed: far * bare,
	};
	if (detail <= 0) return averaged;
	const district = districtAt(x, y, layout, unit);
	const { along, across, alongX, alongY, borderM, outAlong, outAcross } = district;
	const field = fieldAt(district, layout, unit);
	const { alongFrom, alongTo, acrossFrom, acrossTo } = field;
	const middleAlong = (alongFrom + alongTo) / 2;
	const middleAcross = (acrossFrom + acrossTo) / 2;
	const middleX = district.middleX + alongX * middleAlong - alongY * middleAcross;
	const middleY = district.middleY + alongY * middleAlong + alongX * middleAcross;
	if (densityAt(middleX, middleY) < FIELDS.worked) return averaged;
	const near = thin * detail;
	const own = unit(district.i * FIELDS.perDistrict + field.part, district.j, FIELDS.saltField);

	const edgeM = Math.min(
		borderM,
		along - alongFrom,
		alongTo - along,
		across - acrossFrom,
		acrossTo - across,
	);
	const line =
		clamp01((lineM * HALF - edgeM) / pixelM + HALF) *
		Math.min(1, lineM / (pixelM * FIELDS.lineFullPx));

	// The crop is a place on the range from leaf to grain to plowed, and a blend near the two borders.
	const crop = (district.crops + FIELDS.variety * own) % 1;
	const grown = cropShares(climateAt(middleX, middleY));
	const past = (at: number) => smooth((crop - at) / (2 * FIELDS.ripening) + HALF);
	const pastLeaf = past(grown.leaf);
	const plowed = past(grown.leaf + grown.grain);
	const kinds = { leaf: 1 - pastLeaf, grain: pastLeaf - plowed, plowed };
	// The width of the field here, measured at a right angle to the district's border.
	const farAlong = (outAlong < 0 ? alongTo - along : along - alongFrom) / away(outAlong);
	const farAcross = (outAcross < 0 ? acrossTo - across : across - acrossFrom) / away(outAcross);
	const wideM = borderM + Math.min(farAlong, farAcross);
	const plowable = near * clamp01((wideM - FIELDS.verge * largestM) / pixelM + HALF);
	// Soften the edge between two fields over one pixel.
	const whole = clamp01(edgeM / pixelM + HALF);
	const grows = (own: number, average: number) => plowable * (average + (own - average) * whole);

	const drawn = clamp01((rowM / pixelM - FIELDS.rowsFromPx) / FIELDS.rowsRangePx);
	let rowAlong = 0;
	let rowAcross = 0;
	if (drawn > 0) {
		const isLong = alongTo - alongFrom >= acrossTo - acrossFrom;
		const isTurned = (own * FIELDS.thirdDigits) % 1 < FIELDS.turned;
		const runsAlong = isLong !== isTurned;
		const way = (runsAlong ? across - acrossFrom : along - alongFrom) / rowM;
		const part = way - Math.floor(way);
		// A row has two sides, each a parabola.
		const side = part < HALF ? 16 * part * (HALF - part) : -16 * (part - HALF) * (1 - part);
		const { rowsIn } = FIELDS;
		const slope =
			(rowsIn.leaf * kinds.leaf + rowsIn.grain * kinds.grain + rowsIn.plowed * kinds.plowed) *
			side *
			drawn *
			plowable *
			smooth(edgeM / (FIELDS.headland * rowM));
		if (runsAlong) rowAcross = slope;
		else rowAlong = slope;
	}
	return {
		leaf: averaged.leaf + grows(kinds.leaf, around.leaf),
		grain: averaged.grain + grows(kinds.grain, around.grain),
		plowed: averaged.plowed + grows(kinds.plowed, bare),
		tone: plowable * FIELDS.toneSpread * (2 * ((own * FIELDS.secondDigits) % 1) - 1),
		line: near * line,
		rowEast: rowAlong * alongX - rowAcross * alongY,
		rowSouth: rowAlong * alongY + rowAcross * alongX,
	};
}

/** The size of a rate, kept above zero so it can be divided by. */
function away(rate: number): number {
	return Math.max(Math.abs(rate), FIELDS.leastRate);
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
