// Names set across areas (PLAN D83): a land's, a sea's, a lake's, a range's, a forest's, an
// area's, a realm's. A name runs through the middle of its area along the way the area lies
// longest, no steeper than its style allows, on one gentle arc, spaced out over a share of the
// area's length and sized by how large the area is. It stands as near where it holds on as the
// area lets it, and runs on past the ends of an area too short for it by a share of the area's
// length; or, where its style says, it is set smaller step by step and runs on only at its
// smallest. The names of the kinds of area their style says lead are set before every other name;
// the rest after every name beside a mark and along a line. Each is set by rank and then by id,
// inside its area and clear of every mark and every name set before it; a name with no such room
// is not set.
import type { AreaLabelStyle, LabelStyle } from '@map/packs';
import { type Bounds, GLYPH_STRIDE, type LabelItem, type MarkItem, markReachM } from '@map/scene';
import { Fingerprint } from '@map/shared';
import {
	DEFAULT_TYPEFACE,
	type Face,
	type FaceId,
	type FaceSet,
	faceIdOf,
	type Typeface,
} from '@map/text';
import {
	type AreaShape,
	type Corridor,
	corridorOf,
	depthAt,
	pointOf,
	type Room,
	roomOf,
	type Way,
} from './area-room';
import {
	type Laid,
	laidAlong,
	laidBounds,
	lengthNear,
	type Turned,
	type Walked,
} from './label-along';
import { sizeScaleOf } from './label-overrides';
import {
	boxesBefore,
	boxRound,
	Changes,
	type Crossings,
	grown,
	haloWidthM,
	LABEL_PREFIX,
	type LabelView,
	MM_PER_PT,
	meetsBox,
	meetsCircle,
	type NamesBefore,
	Near,
	type PlacesRound,
	type SetBefore,
	type Setting,
	SIZE_EPSILON_PT,
	SMALLER_BY,
	setIn,
} from './label-room';
import type { Thing } from './places';
import { sameItems } from './same-items';

/** A name to set across an area. */
/** Something that stands over a name: how wide and tall it is, and how far off the name's halo. */
export interface Crown {
	widthM: number;
	heightM: number;
	gapM: number;
}

export interface AreaName {
	/** The entity whose name it is. */
	id: string;
	text: string;
	/** Its class among the style's names of areas. */
	classId: string;
	shape: AreaShape;
	/** Where it holds on, in world meters: it stands as near there as its area lets it. */
	x: number;
	y: number;
	/** Over water, drawn at the water's level: it is not lifted with the ground. */
	water: boolean;
	/** Its own size, as a share of the size its style gives it for its area: absent, the style's. */
	sizeScale?: number;
	/** What stands over it in the overview, centered: a realm's flag, which it is set with as one. */
	crown?: Crown;
}

/** The rules the overview sets names by: those of the classes it shows alone, each as it sets them, and its own spacing. */
export function overviewRules(style: LabelStyle): LabelStyle {
	const areas = Object.fromEntries(
		Object.entries(style.overview.areas).flatMap(([classId, otherwise]) => {
			const rule = style.areas[classId];
			return rule ? [[classId, { ...rule, ...otherwise }]] : [];
		}),
	);
	return { ...style, spacingMm: style.overview.spacingMm, areas };
}

/** The class a thing's name is set as among the style's names of areas; none for what is no area. */
export function areaClassOf(thing: Thing): string | undefined {
	switch (thing.type) {
		case 'landmass':
			return 'landmass';
		case 'water-body':
			return thing.body;
		case 'relief':
		case 'cover-area':
		case 'zone':
		case 'polity':
			return thing.classId;
		default:
			return undefined;
	}
}

/** What names across areas keep clear of: the marks, and the names set before them. */
export interface AreaTaken extends NamesBefore {
	marks: readonly MarkItem[];
	/**
	 * The names beside marks to be set after these, with their places: a name here leaves each
	 * of them a place where its area lets it.
	 */
	beside?: readonly PlacesRound[];
}

/** How names across areas are set beside what they are always held to. */
export interface AreaSetting {
	/**
	 * Each name holds on to its area's middle, wherever it was named or put: as the overview
	 * sets the names a view from afar shows.
	 */
	centered?: boolean;
}

/** Names set across areas, with what of the page each one's glyphs cover, by its label's id. */
export interface AreasSet {
	items: LabelItem[];
	boxes: Map<string, readonly Bounds[]>;
}

/** Marks and names near a name are looked up in square cells this wide on paper. */
const CELL_MM = 4;
/** An area's cells are no finer than this on paper... */
const LEAST_CELL_MM = 0.1;
/** ...and no more than this many cross its longer side. */
const MOST_CELLS = 128;
/** A name's size is rounded to a step of this many points. */
const SIZE_STEP_PT = 0.5;
/** Spacings tried, from the one that spreads a name over its share of the area down to the least. */
const TRACKING_TRIES = 3;
/** A name is tried this many places either side of where it would stand along its corridor... */
const SLIDES = 2;
/** ...each this share of its length on. */
const SLIDE_OF_LENGTH = 0.25;
/** And moved across the corridor up to this many steps either way, each as far as the name is tall, within its room. */
const SHIFTS = 2;
/** One set with something over it is taller, so it may go farther across, and does so sooner than it slides or closes up. */
const CROWNED_SHIFTS = 4;
const CROWNED_SHIFT_COST = 0.4;
/** A way's room counts for less the steeper the way runs: by this share of its climb. */
const TILT_COST = 0.5;
/** A name's ends lie at least this many cells from its corridor's ends. */
const END_CELLS = 1;
/** Along its arc a name never turns from its way by more than this climb. */
const ARC_TILT = 0.2;
/** A name follows no bend tighter than this many ems across: tighter, its glyphs crowd on the inside. */
const LEAST_BEND_EM = 6;
/**
 * What straying from where a name would best stand costs it: for each way after the one with the
 * most room for the least climb, each step closer in spacing, each slide along the corridor, a
 * line through the room's middle rather than leaning toward where the name holds on, and each
 * shift across.
 */
const COST = { way: 2, spacing: 1.5, slide: 1, middle: 1, shift: 1 } as const;
/** No more placements than this are tried for one name. */
const MOST_TRIES = 48;
/**
 * At its smallest, a name still too long for its area runs on past both its ends by as much as
 * this share of the area's length.
 */
const RUN_ON_SHARE = 8;
/**
 * Road and water inside a name's glyphs may come to this many times as long as the name is
 * tall: a crossing or two, not a line run along the name, threaded through its spaced letters.
 */
const CROSSED_HEIGHTS = 2.5;
/**
 * Road and water inside a name's glyphs are counted in whole steps this long on paper, so the
 * count does not hang on the order its parts are found in.
 */
const CROSSED_STEP_MM = 0.05;
const HALF = 0.5;
const LEVEL: Way = { ux: 1, uy: 0 };

/**
 * A name's size in points: the least for an area as small as its style's least extent or
 * smaller, the most for one as large as its most, and between them growing with the area.
 */
export function areaSizePt(rule: AreaLabelStyle, areaM2: number, metersPerMm: number): number {
	const extentMm = Math.sqrt(areaM2) / metersPerMm;
	const { least, most } = rule.extentMm;
	const share = most > least ? Math.min(1, Math.max(0, (extentMm - least) / (most - least))) : 1;
	const size = rule.sizePt.least + share * (rule.sizePt.most - rule.sizePt.least);
	return Math.round(size / SIZE_STEP_PT) * SIZE_STEP_PT;
}

/** A size a name is tried at, with how it is set there. */
interface Try {
	sizePt: number;
	rule: AreaLabelStyle;
	/** How far past its area's ends the name may run, as a share of the area's length. */
	overflow: number;
	/** Run on as far as it needs: set straight, its glyphs free of the area's edge. */
	runsOn: boolean;
}

/**
 * The sizes a name is tried at, its own first. Where its style lets it shrink, each after is
 * `SMALLER_BY` of the one before, in half points, and the last the style's smallest, its spacing
 * let close up; each of those keeps inside its area, and the last is tried again running on past
 * the area's ends where the style lets it.
 */
function triesOf(rule: AreaLabelStyle, sizePt: number): Try[] {
	const { smallest } = rule;
	if (!smallest) return [{ sizePt, rule, overflow: rule.overflow ?? 0, runsOn: false }];
	const closed: AreaLabelStyle = {
		...rule,
		trackingEm: {
			...rule.trackingEm,
			least: Math.min(rule.trackingEm.least, smallest.trackingEm),
		},
	};
	const tries: Try[] = [{ sizePt, rule, overflow: 0, runsOn: false }];
	let last = sizePt;
	for (
		let size = sizePt * SMALLER_BY;
		size >= smallest.sizePt - SIZE_EPSILON_PT;
		size *= SMALLER_BY
	) {
		last = Math.round(size / SIZE_STEP_PT) * SIZE_STEP_PT;
		tries.push({ sizePt: last, rule: closed, overflow: 0, runsOn: false });
	}
	// The steps rarely land on the smallest itself: from 6.5 pt they go to 5.5 and then past 5.
	if (last > smallest.sizePt + SIZE_EPSILON_PT) {
		last = smallest.sizePt;
		tries.push({ sizePt: last, rule: closed, overflow: 0, runsOn: false });
	}
	if (smallest.runsOn) {
		tries.push({ sizePt: last, rule: closed, overflow: RUN_ON_SHARE, runsOn: true });
	}
	return tries;
}

/** The way across the page a way runs at, turned no steeper than `steepest`: never west. */
function tilted({ ux, uy }: Way, steepest: number): Way {
	const east = ux < 0 || (ux === 0 && uy < 0) ? { ux: -ux, uy: -uy } : { ux, uy };
	if (east.ux > 0 && Math.abs(east.uy) <= steepest * east.ux) return east;
	const slope = east.uy < 0 ? -steepest : steepest;
	const length = Math.sqrt(1 + slope * slope);
	return { ux: 1 / length, uy: slope / length };
}

const axesKept = new WeakMap<Room, Map<number, Way>>();

/**
 * The way the cells deep enough for a name lie longest: the long axis of their spread, from
 * the sums of their places, not from an angle. Worked out once for a room and a depth.
 */
function axisOf(room: Room, needM: number): Way {
	let kept = axesKept.get(room);
	if (!kept) {
		kept = new Map();
		axesKept.set(room, kept);
	}
	const found = kept.get(needM);
	if (found) return found;
	const axis = spreadAxis(room, needM);
	kept.set(needM, axis);
	return axis;
}

function spreadAxis(room: Room, needM: number): Way {
	const { columns, rows, depth } = room;
	let n = 0;
	let sx = 0;
	let sy = 0;
	let sxx = 0;
	let syy = 0;
	let sxy = 0;
	for (let j = 0; j < rows; j++) {
		for (let i = 0; i < columns; i++) {
			if ((depth[j * columns + i] ?? 0) < needM) continue;
			n += 1;
			sx += i;
			sy += j;
			sxx += i * i;
			syy += j * j;
			sxy += i * j;
		}
	}
	if (n < 2) return LEVEL;
	const mx = sx / n;
	const my = sy / n;
	const a = sxx / n - mx * mx;
	const c = syy / n - my * my;
	const b = sxy / n - mx * my;
	if (b === 0) return a >= c ? LEVEL : { ux: 0, uy: 1 };
	const halfGap = (a - c) * HALF;
	const largest = (a + c) * HALF + Math.sqrt(halfGap * halfGap + b * b);
	const vx = largest - c;
	const vy = b;
	const length = Math.sqrt(vx * vx + vy * vy);
	return { ux: vx / length, uy: vy / length };
}

/** The ways a name is tried along, the most room for the least climb first. */
function waysOf(room: Room, needM: number, from: { x: number; y: number }, steepest: number) {
	const axis = tilted(axisOf(room, needM), steepest);
	const between = { ux: axis.ux + LEVEL.ux, uy: axis.uy + LEVEL.uy };
	const length = Math.sqrt(between.ux * between.ux + between.uy * between.uy);
	const candidates = [axis, LEVEL, { ux: between.ux / length, uy: between.uy / length }];
	const corridors: { corridor: Corridor; score: number; order: number }[] = [];
	candidates.forEach((way, order) => {
		if (candidates.slice(0, order).some((other) => other.ux === way.ux && other.uy === way.uy)) {
			return;
		}
		const corridor = corridorOf(room, needM, from, way);
		if (!corridor) return;
		const lengthM = (corridor.lo.length - 1) * corridor.stepM;
		const score = lengthM * (1 - TILT_COST * Math.abs(way.uy / way.ux));
		corridors.push({ corridor, score, order });
	});
	return corridors
		.sort((a, b) => b.score - a.score || a.order - b.order)
		.map(({ corridor }) => corridor);
}

/**
 * Where a name's line would best run across a corridor at each of its bins from one to another:
 * through the middle of its room, or leaning toward where the name holds on, moved across by as
 * far as the point the corridor was begun from stands off the middle there, as far as each
 * bin's room allows. A name put somewhere goes there where it can; one left to itself, whose
 * point is the roomiest, runs through the middle either way.
 */
function middles(corridor: Corridor, from: number, to: number, leans: boolean): Float64Array {
	const middleOf = (b: number) => ((corridor.lo[b] ?? 0) + (corridor.hi[b] ?? 0)) * HALF;
	const start = corridor.from;
	const toward = leans
		? Math.min(corridor.hi[start] ?? 0, Math.max(corridor.lo[start] ?? 0, 0)) - middleOf(start)
		: 0;
	const mids = new Float64Array(to - from + 1);
	for (let b = from; b <= to; b++) {
		const v = middleOf(b) + toward;
		mids[b - from] = Math.min(corridor.hi[b] ?? 0, Math.max(corridor.lo[b] ?? 0, v));
	}
	return mids;
}

/** Whether a line across a corridor stands in its room at one of its bins. */
function crossesAt(corridor: Corridor, bin: number, v: number | undefined): boolean {
	const lo = corridor.lo[bin];
	const hi = corridor.hi[bin];
	return lo !== undefined && hi !== undefined && v !== undefined && v >= lo && v <= hi;
}

/**
 * Whether a line across bins from `from` stays in the corridor's room at every bin of the
 * corridor's own; a name too long for its area runs on past the corridor's ends.
 */
function within(corridor: Corridor, from: number, vs: Float64Array): boolean {
	return vs.every((v, k) => {
		const lo = corridor.lo[from + k];
		const hi = corridor.hi[from + k];
		return lo === undefined || hi === undefined || (v >= lo && v <= hi);
	});
}

/** Solves a small linear system by elimination, the largest pivot first; nothing where it has no one answer. */
function solved(matrix: number[][], rhs: number[]): number[] | undefined {
	const n = rhs.length;
	const m = matrix.map((row, i) => [...row, rhs[i] ?? 0]);
	for (let col = 0; col < n; col++) {
		let pivot = col;
		for (let row = col + 1; row < n; row++) {
			if (Math.abs(m[row]?.[col] ?? 0) > Math.abs(m[pivot]?.[col] ?? 0)) pivot = row;
		}
		const top = m[pivot];
		if (!top || (top[col] ?? 0) === 0) return undefined;
		m[pivot] = m[col] ?? top;
		m[col] = top;
		for (let row = col + 1; row < n; row++) {
			const r = m[row];
			if (!r) continue;
			const factor = (r[col] ?? 0) / (top[col] ?? 1);
			for (let k = col; k <= n; k++) r[k] = (r[k] ?? 0) - factor * (top[k] ?? 0);
		}
	}
	const x = new Array<number>(n).fill(0);
	for (let row = n - 1; row >= 0; row--) {
		const r = m[row] ?? [];
		let sum = r[n] ?? 0;
		for (let k = row + 1; k < n; k++) sum -= (r[k] ?? 0) * (x[k] ?? 0);
		x[row] = sum / (r[row] ?? 1);
	}
	return x;
}

/** The polynomial of a degree in `ts` nearest some values, by least squares: its coefficients, lowest first. */
function fitted(ts: Float64Array, values: Float64Array, degree: number): number[] | undefined {
	const size = degree + 1;
	const matrix = Array.from({ length: size }, () => new Array<number>(size).fill(0));
	const rhs = new Array<number>(size).fill(0);
	ts.forEach((t, k) => {
		const powers = [1];
		for (let p = 1; p <= 2 * degree; p++) powers.push((powers[p - 1] ?? 0) * t);
		for (let i = 0; i < size; i++) {
			rhs[i] = (rhs[i] ?? 0) + (powers[i] ?? 0) * (values[k] ?? 0);
			const row = matrix[i];
			if (!row) continue;
			for (let j = 0; j < size; j++) row[j] = (row[j] ?? 0) + (powers[i + j] ?? 0);
		}
	});
	return solved(matrix, rhs);
}

/** The values of a polynomial in `ts`, its coefficients lowest first. */
function valuesOf(ts: Float64Array, coefficients: readonly number[]): Float64Array {
	return Float64Array.from(ts, (t) => {
		let value = 0;
		for (let p = coefficients.length - 1; p >= 0; p--) value = value * t + (coefficients[p] ?? 0);
		return value;
	});
}

/**
 * The climbs, across the corridor for each step along it, between which a line through it runs
 * no steeper on the page than `steepest`.
 */
function climbs({ ux, uy }: Way, steepest: number): { least: number; most: number } {
	return {
		least: (-steepest * ux - uy) / (ux - steepest * uy),
		most: (steepest * ux - uy) / (ux + steepest * uy),
	};
}

/**
 * Lines through the middle of a corridor's room from one bin to another for a name about
 * `centerU`, each as near the middles as its curve comes, the most wanted first: one gentle
 * arc, a parabola whose bend is held to `bend` of the name's length; a straight line; and one
 * along the way through the middle there. Each climbs no steeper than the rule's steepest and
 * stays in the room. A name that runs on past its area is not set on an arc: one fitted to a
 * short corridor bends too far beyond it. Its glyphs are free of the area's edge, so its line
 * need only cross the room at the name's middle: no straight line stays in the room of a
 * winding or lopsided area end to end.
 */
function linesThrough(
	corridor: Corridor,
	from: number,
	to: number,
	centerU: number,
	lengthM: number,
	rule: AreaLabelStyle,
	leans: boolean,
	runsOn: boolean,
	centered: boolean,
): Float64Array[] {
	const halfM = lengthM * HALF;
	const tOf = (bin: number) => (corridor.fromU + bin * corridor.stepM - centerU) / halfM;
	// Fitted to the corridor's own bins, and run on past its ends where the name is longer.
	const first = Math.max(0, from);
	const last = Math.min(corridor.lo.length - 1, to);
	const mids = middles(corridor, first, last, leans);
	const ts = Float64Array.from(mids, (_, k) => tOf(first + k));
	const along = Float64Array.from({ length: to - from + 1 }, (_, k) => tOf(from + k));
	const { least, most } = climbs(corridor.way, rule.steepest);
	const lowest = Math.max(least, -ARC_TILT) * halfM;
	const highest = Math.min(most, ARC_TILT) * halfM;
	const held = (climb: number) => Math.min(highest, Math.max(lowest, climb));
	const tries: number[][] = [];
	const parabola = runsOn ? undefined : fitted(ts, mids, 2);
	if (parabola) {
		const [c0 = 0, c1 = 0, c2 = 0] = parabola;
		const sag = rule.bend * lengthM;
		tries.push([c0, held(c1), Math.min(sag, Math.max(-sag, c2))]);
	}
	const straight = fitted(ts, mids, 1);
	if (straight) {
		const [c0 = 0, c1 = 0] = straight;
		tries.push([c0, held(c1)]);
	}
	const middle = mids[Math.round((centerU - corridor.fromU) / corridor.stepM) - first];
	if (middle !== undefined) {
		tries.push([middle]);
		// Round its middle first, and only where that has no room as the area's shape would have it.
		if (centered) tries.unshift(...tries.map(([, ...turns]) => [middle, ...turns]));
	}
	const lines = tries.map((coefficients) => valuesOf(along, coefficients));
	if (!runsOn) return lines.filter((vs) => within(corridor, from, vs));
	const middleBin = Math.round((centerU - corridor.fromU) / corridor.stepM);
	return lines.filter((vs) => crossesAt(corridor, middleBin, vs[middleBin - from]));
}

/** How far a line across a corridor's bins may move across it, up and down the page, staying in the room. */
function freedom(corridor: Corridor, from: number, vs: Float64Array): { up: number; down: number } {
	let up = Number.POSITIVE_INFINITY;
	let down = Number.POSITIVE_INFINITY;
	vs.forEach((v, k) => {
		const lo = corridor.lo[from + k];
		const hi = corridor.hi[from + k];
		if (lo !== undefined) up = Math.min(up, v - lo);
		if (hi !== undefined) down = Math.min(down, hi - v);
	});
	return { up: Math.max(0, up), down: Math.max(0, down) };
}

/** What names across areas read of the ground: its height, and the tiles that hold it. */
export interface AreaGround {
	heightAt(x: number, y: number): number;
	/** Every tile holding ground, by its key: each the very same object while its ground stands. */
	tiles: ReadonlyMap<string, unknown>;
	/** What of the map a tile's ground is read for, by its key: a reader reads a tile a cell past its edge. */
	readFor(key: string): Bounds;
}

/** An area's room as last laid, with the cells it was laid in. */
interface RoomKept {
	cellM: number;
	room: Room;
}

/**
 * What of the map setting a name read: the page round every glyph it tried, the ground under
 * every line it tried, and the page under every placement it measured against roads and water.
 */
interface Reads {
	page: Bounds;
	ground: Bounds;
	crossed: Bounds;
	/** The names beside marks it passed over a placement for, by their points' ids. */
	crowded: Set<string>;
}

/** A name across an area as last set, with what it was set from and what setting it read. */
interface AreaKept {
	room: Room;
	rule: string;
	text: string;
	faceId: FaceId;
	x: number;
	y: number;
	rank: number;
	sizeScale: number;
	/** The ground under every line tried, for a name lifted with it. */
	ground: Bounds;
	/**
	 * The page under every placement measured against roads and water: only there can a road
	 * that comes or goes change which is taken.
	 */
	crossed: Bounds;
	item?: LabelItem;
	boxes: Bounds[];
	/** What of the page setting it read, grown by how near two names may come. */
	reads: Bounds;
	/**
	 * The names beside marks it passed over a placement for: only one of those changed, or one
	 * whose last place it now takes, can move it.
	 */
	crowded: ReadonlySet<string>;
}

/** Results kept between derives: each is what a fresh computation would give. */
export class AreaLabelCache {
	/** Each area's room, by its shape's key: names that hold on to one region share one. */
	rooms = new Map<string, RoomKept>();
	/** The view, the rules between names, the faces and the roads and water everything below was worked out in. */
	madeIn?: string;
	faces?: FaceSet;
	crossings?: Crossings;
	/** Each mark and each name taken before as at the last derive, by its id: what it is, and what of the page it covers. */
	marks = new Map<string, { key: string; box: Bounds }>();
	before = new Map<string, { key: string; box: Bounds }>();
	/** The marks and the names taken before as the last derive was given them: lists of the very same things changed nothing. */
	marksGiven: readonly MarkItem[] = [];
	beforeGiven: readonly SetBefore[] = [];
	/** The names beside marks to be set after these as at the last derive. */
	besides: readonly PlacesRound[] = [];
	/** Each name as last set, by the id of its entity. */
	placed = new Map<string, AreaKept>();
	/** The tiles of ground as at the last derive. */
	tiles: ReadonlyMap<string, unknown> = new Map();
	/** Each text set in each face at the last derive. */
	settings = new Map<string, Setting>();
	/** How many names were set afresh at the last derive: the rest were kept. */
	worked = 0;
}

/**
 * Of a room's cells, those at least this share as deep as the deepest have room enough to be its
 * middle: an area's middle as the eye takes it, not a narrow neck or a far bay.
 */
const MIDDLE_DEPTH_SHARE = 0.5;

const middlesKept = new WeakMap<Room, { x: number; y: number }>();

/** The cells of a room's largest part in one piece, by their places: what the eye takes for the area. */
function mainPart({ columns, depth }: Room): readonly number[] {
	const seen = new Uint8Array(depth.length);
	let largest: number[] = [];
	for (let first = 0; first < depth.length; first++) {
		if (seen[first] || (depth[first] ?? 0) <= 0) continue;
		const part = [first];
		seen[first] = 1;
		for (let at = 0; at < part.length; at++) {
			const k = part[at] as number;
			const i = k % columns;
			for (const next of [
				i > 0 ? k - 1 : -1,
				i < columns - 1 ? k + 1 : -1,
				k - columns,
				k + columns,
			]) {
				if (next < 0 || next >= depth.length || seen[next] || (depth[next] ?? 0) <= 0) continue;
				seen[next] = 1;
				part.push(next);
			}
		}
		if (part.length > largest.length) largest = part;
	}
	return largest;
}

/**
 * Where an area's name stands round its middle: of the cells of its largest part, the one with room
 * enough nearest the middle of them all. An island off a realm's coast does not pull its name out to
 * sea, and a lobed land is held by its middle, where its deepest cell may lie off in one lobe.
 */
function middleCell(room: Room): { x: number; y: number } {
	let found = middlesKept.get(room);
	if (!found) {
		const { columns, depth, deepestM, x0, y0, cellM } = room;
		const part = mainPart(room).toSorted((a, b) => a - b);
		const midI = part.reduce((sum, k) => sum + (k % columns), 0) / Math.max(1, part.length);
		const midJ =
			part.reduce((sum, k) => sum + Math.floor(k / columns), 0) / Math.max(1, part.length);
		const deepest = part.reduce((most, k) => Math.max(most, depth[k] ?? 0), 0) || deepestM;
		const enough = deepest * MIDDLE_DEPTH_SHARE;
		let best = Math.max(0, depth.indexOf(deepest));
		let bestApart = Number.POSITIVE_INFINITY;
		for (const k of part) {
			if ((depth[k] ?? 0) < enough) continue;
			const di = (k % columns) - midI;
			const dj = Math.floor(k / columns) - midJ;
			const apart = di * di + dj * dj;
			if (apart < bestApart) {
				bestApart = apart;
				best = k;
			}
		}
		found = { x: x0 + (best % columns) * cellM, y: y0 + Math.floor(best / columns) * cellM };
		middlesKept.set(room, found);
	}
	return found;
}

/** The middle of an area for a name with something standing on it: the two together are round it. */
function middleUnder(room: Room, crown?: Crown): { x: number; y: number } {
	const { x, y } = middleCell(room);
	return { x, y: y + (crown ? (crown.heightM + crown.gapM) * HALF : 0) };
}

/** The smallest box round two. */
function joined(a: Bounds, b: Bounds): Bounds {
	return {
		minX: Math.min(a.minX, b.minX),
		minY: Math.min(a.minY, b.minY),
		maxX: Math.max(a.maxX, b.maxX),
		maxY: Math.max(a.maxY, b.maxY),
	};
}

const NOWHERE: Bounds = {
	minX: Number.POSITIVE_INFINITY,
	minY: Number.POSITIVE_INFINITY,
	maxX: Number.NEGATIVE_INFINITY,
	maxY: Number.NEGATIVE_INFINITY,
};

interface Placing {
	name: AreaName;
	rule: AreaLabelStyle;
	face: Face;
	faceId: FaceId;
	text: string;
	emM: number;
	scale: number;
	/** The room it keeps round its letters, and how far out its halo is drawn. */
	clearM: number;
	haloM: number;
	room: Room;
	/** How far past its area's ends the name may run, as a share of the area's length. */
	overflow: number;
	/** Run on as far as it needs: set straight, its glyphs free of the area's edge. */
	runsOn: boolean;
	/** Set round the point it holds on to, before the middle of the room there. */
	centered: boolean;
	/** Set only where what stands over it has room as well. */
	crowned: boolean;
}

/**
 * The names of areas, each set across its area where the scene draws it, clear of the marks and
 * names already taken, and off the roads and water in `crossings` where it can. An area with no
 * name, no room or no label in the style has none. A name is kept as it was set while its area,
 * its rule, its text and where it holds on are the very same, and nothing its setting read has
 * changed: the marks, names, roads and water near every place it tried, and the ground under
 * every line it tried.
 */
export function areaLabels(
	names: readonly AreaName[],
	taken: AreaTaken,
	style: LabelStyle,
	faces: FaceSet,
	view: LabelView,
	ground: AreaGround,
	quantumM: number,
	cache: AreaLabelCache,
	crossings?: Crossings,
	typeface: Typeface = DEFAULT_TYPEFACE,
	{ centered = false }: AreaSetting = {},
): AreasSet {
	const { metersPerMm, liftPerM, extent } = view;
	const cellM = CELL_MM * metersPerMm;
	const spacingM = style.spacingMm * metersPerMm;
	const madeIn = [
		metersPerMm,
		liftPerM,
		extent.minX,
		extent.minY,
		extent.maxX,
		extent.maxY,
		style.spacingMm,
		JSON.stringify(style.halo),
		typeface,
	].join('\n');
	if (cache.madeIn !== madeIn || cache.faces !== faces || cache.crossings !== crossings) {
		cache.placed = new Map();
		cache.marks = new Map();
		cache.before = new Map();
		cache.marksGiven = [];
		cache.beforeGiven = [];
		cache.besides = [];
		cache.madeIn = madeIn;
		cache.faces = faces;
		cache.crossings = crossings;
	}
	/** Where a mark taken before is drawn on the page, and how far it reaches. */
	const drawnMark = (mark: MarkItem) => ({
		x: mark.x,
		y: mark.y - mark.heightM * liftPerM,
		reach: markReachM(mark),
	});
	const takenBoxesOf = (label: SetBefore) => boxesBefore(label, liftPerM, taken.boxes);
	// Marks and names are drawn and sorted into cells only once a name is to be set afresh:
	// most derives keep every name and look nothing up.
	const own: Bounds[] = [];
	let near:
		| { marks: Near; drawn: ReturnType<typeof drawnMark>[]; set: Near; boxes: Bounds[] }
		| undefined;
	const nearOf = () => {
		if (!near) {
			const into = {
				marks: new Near(cellM, extent),
				drawn: taken.marks.map(drawnMark),
				set: new Near(cellM, extent),
				boxes: [...taken.labels.flatMap(takenBoxesOf), ...own],
			};
			into.drawn.forEach(({ x, y, reach }, index) => {
				into.marks.add(index, x - reach, y - reach, x + reach, y + reach);
			});
			into.boxes.forEach((box, index) => {
				into.set.add(index, box.minX, box.minY, box.maxX, box.maxY);
			});
			near = into;
		}
		return near;
	};
	const take = (box: Bounds) => {
		own.push(box);
		if (!near) return;
		near.set.add(near.boxes.length, box.minX, box.minY, box.maxX, box.maxY);
		near.boxes.push(box);
	};
	// What changed since the last derive, and where on the page: marks and names taken before
	// that came, went or changed, names across areas gone or now set in another turn, and, as
	// each is set, those that came out otherwise. A name nothing near which changed is kept.
	const changed = new Changes(cellM, extent);
	const change = (box: Bounds) => {
		if (box.minX <= box.maxX) changed.add(box);
	};
	// What each mark and name taken before is and covers, as kept where it is the same as at the
	// last derive: only what came, went or changed is a change.
	const differ = (
		last: ReadonlyMap<string, { key: string; box: Bounds }>,
		items: readonly { id: string; key?: string }[],
		boxOf: (index: number) => Bounds,
	) => {
		const now = new Map<string, { key: string; box: Bounds }>();
		items.forEach(({ id, key = '' }, index) => {
			const before = last.get(id);
			if (before?.key === key) {
				now.set(id, before);
				return;
			}
			const box = boxOf(index);
			now.set(id, { key, box });
			change(box);
			if (before) change(before.box);
		});
		for (const [id, { box }] of last) if (!now.has(id)) change(box);
		return now;
	};
	// Lists of the very same marks and names as at the last derive have changed nothing.
	if (!sameItems(taken.marks, cache.marksGiven)) {
		cache.marks = differ(cache.marks, taken.marks, (index) => {
			const mark = taken.marks[index];
			if (!mark) return NOWHERE;
			const { x, y, reach } = drawnMark(mark);
			return { minX: x - reach, minY: y - reach, maxX: x + reach, maxY: y + reach };
		});
		cache.marksGiven = taken.marks;
	}
	if (!sameItems(taken.labels, cache.beforeGiven)) {
		cache.before = differ(cache.before, taken.labels, (index) => {
			const label = taken.labels[index];
			return label ? boxRound(takenBoxesOf(label)) : NOWHERE;
		});
		cache.beforeGiven = taken.labels;
	}
	// The names beside marks whose places came, went or changed since the last derive. They come
	// in the order they are set, so mostly each stands where it stood in the last derive's list.
	const besides = taken.beside ?? [];
	const besidesChanged = new Set<string>();
	const changedBesides: number[] = [];
	const lastBesides = cache.besides;
	const aligned =
		lastBesides.length === besides.length &&
		besides.every(({ id }, index) => lastBesides[index]?.id === id);
	const lastPlaces = aligned
		? undefined
		: new Map(lastBesides.map(({ id, places }) => [id, places]));
	besides.forEach((beside, index) => {
		const before = lastPlaces ? lastPlaces.get(beside.id) : lastBesides[index]?.places;
		if (before === beside.places) return;
		besidesChanged.add(beside.id);
		changedBesides.push(index);
	});
	if (lastPlaces) {
		const now = new Set(besides.map(({ id }) => id));
		for (const { id } of lastBesides) if (!now.has(id)) besidesChanged.add(id);
	}
	cache.besides = besides;
	const wetChanged = new Changes(cellM, extent);
	for (const box of crossings?.lastChanged ?? []) wetChanged.add(box);
	// Ground that changed: a name lifted with ground it read is set afresh.
	const groundChanged = new Changes(cellM, extent);
	if (ground.tiles !== cache.tiles) {
		const groundChange = (key: string) => groundChanged.add(ground.readFor(key));
		for (const [key, tile] of ground.tiles) if (cache.tiles.get(key) !== tile) groundChange(key);
		for (const key of cache.tiles.keys()) if (!ground.tiles.has(key)) groundChange(key);
		cache.tiles = ground.tiles;
	}
	const clear = (box: Bounds): boolean => {
		if (
			box.minX < extent.minX ||
			box.maxX > extent.maxX ||
			box.minY < extent.minY ||
			box.maxY > extent.maxY
		) {
			return false;
		}
		let free = true;
		const { marks: markNear, drawn, set: setNear, boxes } = nearOf();
		markNear.visit(box, (index) => {
			const mark = drawn[index];
			if (free && mark && meetsCircle(box, mark.x, mark.y, mark.reach)) free = false;
		});
		if (!free) return false;
		setNear.visit(
			{
				minX: box.minX - spacingM,
				minY: box.minY - spacingM,
				maxX: box.maxX + spacingM,
				maxY: box.maxY + spacingM,
			},
			(index) => {
				const other = boxes[index];
				if (free && other && meetsBox(box, other, spacingM)) free = false;
			},
		);
		return free;
	};
	// Names beside marks, set after these: of each one's places no other mark bars, a name here
	// leaves it one where it can. They are looked up only as a name is set afresh near them, by
	// the middle of what their places cover and how far from it those reach.
	let besideNear: { near: Near; reachM: number } | undefined;
	const besideNearOf = () => {
		if (!besideNear) {
			const near = new Near(cellM, extent);
			let reachM = 0;
			besides.forEach(({ covers }, index) => {
				const x = (covers.minX + covers.maxX) * HALF;
				const y = (covers.minY + covers.maxY) * HALF;
				reachM = Math.max(reachM, covers.maxX - x, covers.maxY - y);
				near.add(index, x, y, x, y);
			});
			besideNear = { near, reachM };
		}
		return besideNear;
	};
	let markIds: Map<string, number> | undefined;
	const unbarred = new Map<number, Bounds[]>();
	const placesUnbarred = (index: number): Bounds[] => {
		let open = unbarred.get(index);
		if (!open) {
			const beside = besides[index];
			const { marks: markNear, drawn } = nearOf();
			markIds ??= new Map(taken.marks.map(({ id }, at) => [id, at]));
			const own = beside ? markIds.get(beside.markId) : undefined;
			open = (beside?.places ?? []).flatMap(({ box, outside }) => {
				if (outside) return [];
				let barred = false;
				markNear.visit(box, (at) => {
					const mark = drawn[at];
					if (!barred && at !== own && mark && meetsCircle(box, mark.x, mark.y, mark.reach)) {
						barred = true;
					}
				});
				return barred ? [] : [box];
			});
			unbarred.set(index, open);
		}
		return open;
	};
	const takenBefore = (box: Bounds): boolean => {
		const { set: setNear, boxes } = nearOf();
		let met = false;
		setNear.visit(grown(box, spacingM), (at) => {
			const other = boxes[at];
			if (!met && other && meetsBox(box, other, spacingM)) met = true;
		});
		return met;
	};
	/** Whether glyphs laid here take the last of the places a name beside a mark is left. */
	const takesLast = (index: number, laid: readonly Bounds[]): boolean => {
		const left = placesUnbarred(index).filter((box) => !takenBefore(box));
		return (
			left.length > 0 && left.every((box) => laid.some((other) => meetsBox(box, other, spacingM)))
		);
	};
	/** Whether glyphs laid here take the last place of a name beside a mark: the first such is told. */
	const crowds = (laid: readonly Bounds[], reads: Reads): boolean => {
		if (besides.length === 0 || laid.length === 0) return false;
		const round = grown(boxRound(laid), spacingM);
		const { near, reachM } = besideNearOf();
		let crowded = false;
		near.visit(grown(round, reachM), (index) => {
			const beside = besides[index];
			if (crowded || !beside || !meetsBox(beside.covers, round, 0)) return;
			reads.page = joined(reads.page, beside.covers);
			if (takesLast(index, laid)) {
				reads.crowded.add(beside.id);
				crowded = true;
			}
		});
		return crowded;
	};
	/** Whether a name kept as it was takes the last place of a name beside a mark that changed. */
	const takesChanged = (laid: readonly Bounds[]): boolean => {
		if (changedBesides.length === 0 || laid.length === 0) return false;
		const round = grown(boxRound(laid), spacingM);
		return changedBesides.some((index) => {
			const beside = besides[index];
			return beside !== undefined && meetsBox(beside.covers, round, 0) && takesLast(index, laid);
		});
	};
	/**
	 * What a name kept as it was reads now of the names beside marks that changed near it: the
	 * places it took none of stay open only while nothing else takes them, so it reads them.
	 */
	const nearChanged = (laid: readonly Bounds[]): Bounds => {
		let page = NOWHERE;
		if (changedBesides.length === 0 || laid.length === 0) return page;
		const round = grown(boxRound(laid), spacingM);
		for (const index of changedBesides) {
			const beside = besides[index];
			if (beside && meetsBox(beside.covers, round, 0)) page = joined(page, beside.covers);
		}
		return page;
	};
	const named = names
		.flatMap((name) => {
			const rule = style.areas[name.classId];
			return rule && name.text ? [{ name, rule }] : [];
		})
		.sort((a, b) => a.rule.rank - b.rule.rank || (a.name.id < b.name.id ? -1 : 1));
	// A name gone, or now set in another turn, no longer bars the names set after it where it stood.
	const turns = new Map(named.map(({ name, rule }) => [name.id, rule.rank]));
	for (const [id, last] of cache.placed) {
		if (turns.get(id) !== last.rank) for (const box of last.boxes) change(box);
	}
	const rules = new Map(
		Object.entries(style.areas).map(([id, rule]) => [id, JSON.stringify(rule)]),
	);
	const roomsNow = new Map<string, RoomKept>();
	const placedNow = new Map<string, AreaKept>();
	const settingsNow = new Map<string, Setting>();
	const items: LabelItem[] = [];
	const boxesOf = new Map<string, readonly Bounds[]>();
	cache.worked = 0;
	for (const { name: given, rule } of named) {
		const faceId = faceIdOf(typeface, rule.face);
		const face = faces.get(faceId);
		if (!face) continue;
		const { shape } = given;
		const { bounds } = shape;
		const spanM = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
		const roomCellM = Math.max(spanM / MOST_CELLS, LEAST_CELL_MM * metersPerMm);
		const roomKey = `${roomCellM}\n${shape.key}`;
		const roomKept = roomsNow.get(roomKey) ??
			cache.rooms.get(roomKey) ?? { cellM: roomCellM, room: roomOf(shape, quantumM, roomCellM) };
		roomsNow.set(roomKey, roomKept);
		const { room } = roomKept;
		const name = centered ? { ...given, ...middleUnder(room, given.crown) } : given;
		const ruleKey = rules.get(name.classId) ?? '';
		const text = rule.capitals ? name.text.toUpperCase() : name.text;
		const sizeScale = sizeScaleOf({ sizeScale: name.sizeScale });
		const last = cache.placed.get(name.id);
		if (
			last &&
			last.room === room &&
			last.rule === ruleKey &&
			last.text === text &&
			last.faceId === faceId &&
			last.x === name.x &&
			last.y === name.y &&
			last.rank === rule.rank &&
			last.sizeScale === sizeScale &&
			!changed.meets(last.reads) &&
			!wetChanged.meets(last.crossed) &&
			(name.water || !groundChanged.meets(last.ground)) &&
			![...last.crowded].some((id) => besidesChanged.has(id)) &&
			!takesChanged(last.boxes)
		) {
			for (const box of last.boxes) take(box);
			if (last.item) {
				items.push(last.item);
				boxesOf.set(last.item.id, last.boxes);
			}
			const now = nearChanged(last.boxes);
			placedNow.set(
				name.id,
				now.minX > now.maxX ? last : { ...last, reads: joined(last.reads, grown(now, spacingM)) },
			);
			continue;
		}
		cache.worked += 1;
		const reads: Reads = {
			page: NOWHERE,
			ground: NOWHERE,
			crossed: NOWHERE,
			crowded: new Set(),
		};
		let set: { placing: Placing; laid: LaidAcross } | undefined;
		const sizes = triesOf(rule, areaSizePt(rule, room.areaM2, metersPerMm) * sizeScale);
		// Where no size has room for what stands over it, a name is set as if it had nothing there.
		const wanted = [
			...(name.crown ? sizes.map((size) => ({ ...size, crowned: true })) : []),
			...sizes.map((size) => ({ ...size, crowned: false })),
		];
		for (const { sizePt, rule: setAs, overflow, runsOn, crowned } of wanted) {
			const emM = sizePt * MM_PER_PT * metersPerMm;
			const placing: Placing = {
				name,
				rule: setAs,
				face,
				faceId,
				text,
				emM,
				scale: emM / face.unitsPerEm,
				clearM: rule.clearMm * metersPerMm,
				haloM: haloWidthM(style.halo, emM, metersPerMm),
				room,
				overflow,
				runsOn,
				centered,
				crowned,
			};
			const laid = placeAcross(
				placing,
				{ kept: cache.settings, now: settingsNow },
				view,
				ground,
				{ clear, crowds },
				reads,
				crossings,
			);
			if (laid) {
				set = { placing, laid };
				break;
			}
		}
		const laid = set?.laid;
		const item = set && labelItem(set.placing, set.laid, liftPerM);
		// The room of what stands over it is taken with its own.
		const boxes = laid?.crown ? [...laid.boxes, laid.crown] : (laid?.boxes ?? []);
		for (const box of boxes) take(box);
		if (item) {
			items.push(item);
			boxesOf.set(item.id, boxes);
		}
		const readsPage = {
			minX: reads.page.minX - spacingM,
			minY: reads.page.minY - spacingM,
			maxX: reads.page.maxX + spacingM,
			maxY: reads.page.maxY + spacingM,
		};
		placedNow.set(name.id, {
			room,
			rule: ruleKey,
			text,
			faceId,
			x: name.x,
			y: name.y,
			rank: rule.rank,
			sizeScale,
			ground: reads.ground,
			crossed: reads.crossed,
			...(item ? { item } : {}),
			boxes,
			reads: readsPage,
			crowded: reads.crowded,
		});
		const same = last?.item?.key === item?.key && last?.item?.id === item?.id;
		if (!same) {
			for (const box of last?.boxes ?? []) change(box);
			for (const box of boxes) change(box);
		}
	}
	cache.rooms = roomsNow;
	cache.placed = placedNow;
	cache.settings = settingsNow;
	return { items, boxes: boxesOf };
}

/** What a name laid across its area is held to: clear of what is taken, and leaving names beside marks a place. */
interface Holds {
	clear: (box: Bounds) => boolean;
	crowds: (laid: readonly Bounds[], reads: Reads) => boolean;
}

/**
 * A name laid across its area: on the way, spacing, place and shift that cost least and hold it
 * clear, of those that leave every name beside a mark a place and that no road or water runs
 * along; else the cheapest of those that leave every name a place; else the cheapest clear.
 */
function placeAcross(
	placing: Placing,
	settings: { kept: ReadonlyMap<string, Setting>; now: Map<string, Setting> },
	view: LabelView,
	ground: AreaGround,
	{ clear, crowds }: Holds,
	reads: Reads,
	crossings: Crossings | undefined,
): LaidAcross | undefined {
	const { name, rule, face, text, emM, scale, clearM, room } = placing;
	const { metersPerMm } = view;
	const natural = setIn(face, text, settings.kept, settings.now);
	const insetM = rule.insetMm * metersPerMm;
	const needM = (natural.ink.maxY - natural.ink.minY) * scale * HALF + clearM + insetM;
	if (room.deepestM < needM) return undefined;
	const gaps = Math.max(0, natural.glyphs.length - 1);
	const leastBendM = LEAST_BEND_EM * emM;
	// Every way, spacing, place along and shift across, each costing what it strays from where
	// the name would best stand; the cheapest that holds the name clear is taken.
	const plans = waysOf(room, needM, name, rule.steepest).map((corridor) => {
		const count = corridor.lo.length;
		const { stepM } = corridor;
		const spareM = END_CELLS * stepM;
		const roomM = (count - 1) * stepM - 2 * spareM;
		const wanted =
			gaps > 0
				? Math.min(
						rule.trackingEm.most,
						Math.max(
							rule.trackingEm.least,
							(rule.spread * roomM - natural.advance * scale) / (gaps * emM),
						),
					)
				: rule.trackingEm.least;
		const spacings = Array.from(
			{ length: TRACKING_TRIES },
			(_, step) =>
				wanted - ((wanted - rule.trackingEm.least) * step) / Math.max(1, TRACKING_TRIES - 1),
		)
			.filter((tracking, index, all) => all.indexOf(tracking) === index)
			.map((trackingEm) => {
				const setting = setIn(face, text, settings.kept, settings.now, trackingEm);
				const lengthM = setting.advance * scale;
				if (lengthM > roomM) {
					// Too long for its area, a name may run on past both its ends by a share of the
					// area's length, its middle in the middle of the area: the corridor falls short of
					// the area's ends by the room the name's height takes.
					const areaM = roomM + 2 * (spareM + needM);
					const fits = lengthM <= areaM * (1 + placing.overflow);
					const middle = corridor.fromU + (count - 1) * stepM * HALF;
					return { setting, lengthM, centers: fits ? [{ u: middle, slide: 0 }] : [] };
				}
				const firstU = corridor.fromU + spareM + lengthM * HALF;
				const lastU = corridor.fromU + (count - 1) * stepM - spareM - lengthM * HALF;
				const at = Math.min(lastU, Math.max(firstU, 0));
				const centers = [{ u: at, slide: 0 }];
				for (let k = 1; k <= SLIDES; k++) {
					for (const sign of [1, -1]) {
						const u = Math.min(lastU, Math.max(firstU, at + sign * k * SLIDE_OF_LENGTH * lengthM));
						if (!centers.some((center) => center.u === u)) centers.push({ u, slide: k });
					}
				}
				return { setting, lengthM, centers };
			});
		return { corridor, spareM, spacings };
	});
	const shifts = placing.crowned ? CROWNED_SHIFTS : SHIFTS;
	const shiftCost = placing.crowned ? CROWNED_SHIFT_COST : COST.shift;
	const options: {
		cost: number;
		way: number;
		spacing: number;
		center: number;
		leans: boolean;
		shift: number;
	}[] = [];
	plans.forEach(({ spacings }, way) => {
		spacings.forEach(({ centers }, spacing) => {
			centers.forEach(({ slide }, center) => {
				for (const leans of [true, false]) {
					for (let shift = -shifts; shift <= shifts; shift++) {
						const cost =
							way * COST.way +
							spacing * COST.spacing +
							slide * COST.slide +
							(leans ? 0 : COST.middle) +
							Math.abs(shift) * shiftCost;
						options.push({ cost, way, spacing, center, leans, shift });
					}
				}
			});
		});
	});
	// A stable sort: of options that cost alike, the one listed first.
	options.sort((a, b) => a.cost - b.cost);
	const lines = new Map<
		string,
		{ from: number; vs: Float64Array; up: number; down: number } | null
	>();
	const crossedStepM = CROSSED_STEP_MM * metersPerMm;
	let crossedSteps: number | undefined;
	let fallback: LaidAcross | undefined;
	let crowding: LaidAcross | undefined;
	let tries = 0;
	for (const option of options) {
		const plan = plans[option.way];
		const spacing = plan?.spacings[option.spacing];
		const center = spacing?.centers[option.center];
		if (!plan || !spacing || !center) continue;
		const key = `${option.way}/${option.spacing}/${option.center}/${option.leans}`;
		let line = lines.get(key);
		if (line === undefined) {
			const { corridor, spareM } = plan;
			const { stepM, fromU } = corridor;
			const halfM = spacing.lengthM * HALF + spareM;
			const from = Math.floor((center.u - halfM - fromU) / stepM);
			const to = Math.ceil((center.u + halfM - fromU) / stepM);
			const vs = linesThrough(
				corridor,
				from,
				to,
				center.u,
				spacing.lengthM,
				rule,
				option.leans,
				placing.runsOn,
				placing.centered,
			).find((each) => bendsWithin(corridor, from, each, leastBendM, emM));
			line = vs ? { from, vs, ...freedom(corridor, from, vs) } : null;
			lines.set(key, line);
		}
		if (!line) continue;
		if (tries++ >= MOST_TRIES) break;
		const step = option.shift * 2 * needM;
		if (step > line.down || -step > line.up) continue;
		const shift = step;
		const laid = layAcross(
			placing,
			plan.corridor,
			line.from,
			line.vs,
			shift,
			spacing.setting,
			view,
			ground,
			leastBendM,
			clear,
			reads,
		);
		if (!laid) continue;
		if (crowds(laid.boxes, reads)) {
			crowding ??= laid;
			continue;
		}
		if (!crossings) return laid;
		reads.crossed = joined(reads.crossed, boxRound(laid.boxes));
		const strip = laid.turned[0]?.box;
		crossedSteps ??= Math.floor(
			(CROSSED_HEIGHTS * (strip ? strip.maxY - strip.minY : 0)) / crossedStepM,
		);
		if (crossedIn(laid, crossings, crossedStepM) <= crossedSteps) return laid;
		fallback ??= laid;
	}
	return fallback ?? crowding;
}

/** How much road and water lies inside a laid name's glyphs, in whole steps, each glyph read in its own frame. */
function crossedIn(laid: Laid, crossings: Crossings, stepM: number): number {
	let steps = 0;
	laid.turned.forEach((glyph, index) => {
		const box = laid.boxes[index];
		if (!box) return;
		crossings.any(box, undefined, (segment) => {
			steps += Math.floor(lengthNear(segment, glyph, 0) / stepM);
			return false;
		});
	});
	return steps;
}

/**
 * A name laid along a line across a corridor's bins, moved across it by `shift`, as the scene
 * draws it: lifted by the ground's height along it, or at the water's level. Every glyph's
 * strip lies clear of what is taken, and inside the area, its inset clear of the edge, but for
 * a name running on at its smallest, which may hang past the edge: over the sea from an
 * island's shore, over the land round a lake.
 */
function layAcross(
	placing: Placing,
	corridor: Corridor,
	from: number,
	vs: Float64Array,
	shift: number,
	setting: Setting,
	{ metersPerMm, liftPerM }: LabelView,
	ground: AreaGround,
	leastBendM: number,
	clear: (box: Bounds) => boolean,
	reads: Reads,
): LaidAcross | undefined {
	const { name, rule, face, scale, clearM, room, runsOn } = placing;
	const count = vs.length;
	const xs = new Float64Array(count);
	const ys = new Float64Array(count);
	let sum = 0;
	for (let k = 0; k < count; k++) {
		const u = corridor.fromU + (from + k) * corridor.stepM;
		const { x, y } = pointOf(corridor, u, (vs[k] ?? 0) + shift);
		xs[k] = x;
		ys[k] = y;
		if (!name.water) sum += ground.heightAt(x, y);
		reads.ground = joined(reads.ground, { minX: x, minY: y, maxX: x, maxY: y });
	}
	const heightM = sum / count;
	const liftM = heightM * liftPerM;
	for (let k = 0; k < count; k++) ys[k] = (ys[k] ?? 0) - liftM;
	const walk: Walked = {
		xs,
		ys,
		heights: new Float64Array(count).fill(heightM),
		halves: new Float64Array(count),
	};
	const insetM = rule.insetMm * metersPerMm;
	const { way } = corridor;
	const firstU = corridor.fromU;
	const lastU = corridor.fromU + (corridor.lo.length - 1) * corridor.stepM;
	const inside = (strip: Turned): boolean => {
		if (runsOn) return true;
		const { ox, oy, ux, uy, box } = strip;
		// A glyph past the corridor's ends, of a name running on past its area, lies outside it.
		const midAlong = (box.minX + box.maxX) * HALF;
		const midDown = (box.minY + box.maxY) * HALF;
		const gx = ox + midAlong * ux - midDown * uy - corridor.x;
		const gy = oy + midAlong * uy + midDown * ux + liftM - corridor.y;
		const u = gx * way.ux + gy * way.uy;
		if (u < firstU || u > lastU) return true;
		for (const along of [box.minX, (box.minX + box.maxX) * HALF, box.maxX]) {
			for (const down of [box.minY, (box.minY + box.maxY) * HALF, box.maxY]) {
				const x = ox + along * ux - down * uy;
				const y = oy + along * uy + down * ux + liftM;
				if (depthAt(room, x, y) < insetM) return false;
			}
		}
		return true;
	};
	const laid = laidAlong(
		walk,
		{ from: 0, to: count - 1, side: 'on' },
		setting,
		face,
		scale,
		0,
		clearM,
		liftPerM,
		leastBendM,
		(box, strip) => {
			reads.page = joined(reads.page, box);
			return inside(strip) && clear(box);
		},
	);
	if (!laid || climbOf(laid, face, scale) > rule.steepest) return undefined;
	const crown = placing.crowned ? crownOver(laid, placing) : undefined;
	if (!crown) return laid;
	reads.page = joined(reads.page, crown);
	return clear(crown) ? { ...laid, crown } : undefined;
}

/** A name laid, with the room of what stands over it. */
interface LaidAcross extends Laid {
	crown?: Bounds;
}

/** The room of what stands over a name laid, its own halo with it. */
function crownOver(laid: Laid, { name, clearM, haloM }: Placing): Bounds | undefined {
	if (!name.crown) return undefined;
	const { widthM, heightM, gapM } = name.crown;
	const { minX, maxX, minY } = boxRound(laid.boxes);
	const middle = (minX + maxX) * HALF;
	const bottom = minY - Math.max(0, haloM - clearM) - gapM;
	return {
		minX: middle - widthM * HALF - haloM,
		minY: bottom - heightM - 2 * haloM,
		maxX: middle + widthM * HALF + haloM,
		maxY: bottom,
	};
}

/** How steeply a name laid runs from its first glyph's origin to its last glyph's end, as climb for each step across. */
function climbOf(laid: Laid, face: Face, scale: number): number {
	const { glyphs } = laid;
	const last = glyphs.length - GLYPH_STRIDE;
	if (last < 0) return 0;
	const advanceM = face.advance(glyphs[last] ?? 0) * scale;
	const dx = (glyphs[last + 1] ?? 0) + (glyphs[last + 3] ?? 1) * advanceM - (glyphs[1] ?? 0);
	const dy = (glyphs[last + 2] ?? 0) + (glyphs[last + 4] ?? 0) * advanceM - (glyphs[2] ?? 0);
	return dx > 0 ? Math.abs(dy / dx) : Number.POSITIVE_INFINITY;
}

/**
 * Whether a line across a corridor's bins bends round no tighter a radius than `leastM`,
 * measured over points about an em apart: tighter, a name's glyphs crowd one another on the
 * inside of the bend.
 */
function bendsWithin(
	corridor: Corridor,
	from: number,
	vs: Float64Array,
	leastM: number,
	emM: number,
): boolean {
	const apart = Math.max(1, Math.round(emM / corridor.stepM));
	const at = (k: number) =>
		pointOf(corridor, corridor.fromU + (from + k) * corridor.stepM, vs[k] ?? 0);
	for (let k = apart; k + apart < vs.length; k++) {
		const a = at(k - apart);
		const b = at(k);
		const c = at(k + apart);
		const ab = apartOf(a, b);
		const bc = apartOf(b, c);
		const ca = apartOf(c, a);
		const twiceArea = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
		// A circle through three points has a radius of their sides' product over four times their area.
		if (twiceArea > 0 && (ab * bc * ca) / (2 * twiceArea) < leastM) return false;
	}
	return true;
}

/** How far apart two points lie. */
function apartOf(a: { x: number; y: number }, b: { x: number; y: number }): number {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	return Math.sqrt(dx * dx + dy * dy);
}

function labelItem(placing: Placing, laid: Laid, liftPerM: number): LabelItem {
	const { name, rule, faceId, text, emM, haloM } = placing;
	const halo = { color: rule.halo, widthM: haloM };
	const bounds = laidBounds(laid, placing, liftPerM);
	const key = new Fingerprint()
		.addString(text)
		.addString(faceId)
		.addNumber(emM)
		.addString(rule.color)
		.addString(halo.color)
		.addNumber(halo.widthM)
		.addNumber(laid.x)
		.addNumber(laid.y)
		.addNumber(laid.heightM);
	for (const value of laid.glyphs) key.addNumber(value);
	return {
		id: `${LABEL_PREFIX}${name.id}`,
		provenance: [name.id],
		key: key.digest(),
		text,
		x: laid.x,
		y: laid.y,
		heightM: laid.heightM,
		face: faceId,
		emM,
		color: rule.color,
		halo,
		glyphs: laid.glyphs,
		bounds,
	};
}
