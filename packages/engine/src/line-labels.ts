// Names set along lines (PLAN D81): a river's along its course, a road's along its way. A name runs along the
// straightest stretch of its line that holds it, near where it holds on, read left to right
// and never steeper than its style allows, beside the line or over it; a long line has its
// name again further along. Names along lines are set after every name beside a mark, by
// rank and then by id, each clear of every mark, of every name set before it and of its own
// line; a line none of whose stretches holds its name clear has none.
import type { LabelStyle, LineLabelStyle, LineSide } from '@map/packs';
import {
	type Bounds,
	GLYPH_STRIDE,
	type LabelItem,
	type LineItem,
	type MarkItem,
	markReachM,
	runOnPage,
} from '@map/scene';
import { Fingerprint } from '@map/shared';
import {
	DEFAULT_TYPEFACE,
	type Face,
	type FaceId,
	type FaceSet,
	faceIdOf,
	type Typeface,
} from '@map/text';
import type { Paths64 } from 'clipper2-ts';
import { wetOf } from './course-water';
import {
	type Crossings,
	LABEL_PREFIX,
	type LabelView,
	lengthInside,
	MM_PER_PT,
	meetsBox,
	meetsCircle,
	Near,
	type Segment,
	type Setting,
	setIn,
} from './label-room';
import { regionAt } from './rings';
import type { Watercourse } from './terrain/watercourses';

/** A line is walked in steps this long on paper. */
const STEP_MM = 0.25;
/** A name runs along its line eased over this much of the line's length to either side, on paper. */
const EASE_MM = 1;
/** A stretch for a name is tried at every so many steps along its line. */
const STRIDE_STEPS = 2;
/** A stretch holds a name with this share of the name's length to spare at either end. */
const END_ROOM = 0.15;
/**
 * A stretch is scored in whole steps of how far it strays from straight, how steep it runs and
 * how far it lies from where its name holds on, each weighed; the lowest score is tried first.
 */
const STRAY_STEP_MM = 0.05;
const STRAY_WEIGHT = 2;
const STEEP_STEP = 0.05;
const STEEP_WEIGHT = 1;
const AWAY_STEP_MM = 4;
const AWAY_WEIGHT = 1;
/** A side further down a style's list costs a stretch this much. */
const SIDE_WEIGHT = 10;
/** Of a line's stretches, at most this many are tried for each name it is to have. */
const TRIES = 48;
/**
 * A name follows no bend tighter than this radius on paper: tighter, and its glyphs crowd one
 * another on the inside of the bend.
 */
const LEAST_BEND_MM = 3;
/** Marks and names near a name are looked up in square cells this wide on paper. */
const CELL_MM = 4;
/**
 * No glyph of a line's name reaches farther from the line's ink, past the gap beside it and the
 * halo, than this many ems: so far round its line is all that setting it reads.
 */
const READ_EMS = 2;
/** A crowded name closes its spacing up to the least its style allows in this many steps. */
const TRACKING_STEPS = 2;
const REPEAT_SEPARATOR = '#';

/** A stretch of a line as drawn on the page. */
export interface LineStretch {
	/** x, y pairs, lifted with the ground. */
	points: ArrayLike<number>;
	/** The height of the ground at each point. */
	heightsM: ArrayLike<number>;
	/** How far the line's ink reaches to either side of each point. */
	halvesM: ArrayLike<number>;
}

/** A name to set along a line. */
export interface NamedLine {
	/** The entity whose name it is. */
	id: string;
	text: string;
	/** Its class among the style's names of lines. */
	classId: string;
	stretches: readonly LineStretch[];
	/**
	 * Where on the page its name holds on: it stands as near there as its line lets it. Absent,
	 * it stands as near the middle of its line as it can.
	 */
	near?: { x: number; y: number };
	/** The key its own segments go by among the roads and water names keep off, which it may run beside. */
	own?: string;
}

/** What names along lines keep clear of besides one another: the marks, and the names beside them. */
export interface Taken {
	marks: readonly MarkItem[];
	labels: readonly LabelItem[];
}

/** A line walked in even steps on the page and eased, with what was read at each step. */
interface Walked {
	xs: Float64Array;
	ys: Float64Array;
	heights: Float64Array;
	halves: Float64Array;
}

/** A stretch of a walked line a name may run along, on a side of it. */
interface Candidate {
	score: number;
	walk: number;
	from: number;
	to: number;
	side: LineSide;
}

/** The strip under a glyph as laid: its origin, the way it runs, and the strip along and down from there. */
interface Turned {
	ox: number;
	oy: number;
	ux: number;
	uy: number;
	box: Bounds;
}

/**
 * A name laid along a stretch: each glyph's origin and direction, what of the page the strip
 * under each glyph covers, and that strip turned the way the glyph runs.
 */
interface Laid {
	glyphs: Float64Array;
	boxes: Bounds[];
	turned: Turned[];
	/** The point of the page it is drawn about, with the ground there. */
	x: number;
	y: number;
	heightM: number;
}

/** Results kept between derives: each is what a fresh computation would give. */
export class LineLabelCache {
	/** Each river's line as last made, by its name's entity's id, with everything it was made from. */
	rivers = new Map<
		string,
		{
			course: Watercourse;
			ground: CourseGround;
			text: string;
			near?: Point;
			own?: string;
			line: NamedLine;
		}
	>();
	/** Each road's line as last made, by its name's entity's id, likewise. */
	roads = new Map<
		string,
		{
			item: LineItem;
			liftPerM: number;
			text: string;
			classId: string;
			own?: string;
			line: NamedLine;
		}
	>();
	/** Each line's stretches walked, kept for the very same line walked in the same steps. */
	walks = new WeakMap<NamedLine, { stepM: number; walks: Walked[] }>();
	/** Each line's stretches for a name scored, by what they were scored for: a span, a rule, a scale. */
	scored = new WeakMap<NamedLine, Map<string, Candidate[]>>();
	/** Each line's own segments as drawn, sorted into cells of a size, which a name beside it keeps off. */
	own = new WeakMap<NamedLine, { cellM: number; segments: Segment[]; cells: Near }>();
	/** The view, the rules between names, the faces and the roads and water all below was worked out in. */
	madeIn?: string;
	faces?: FaceSet;
	crossings?: Crossings;
	/** Each mark and each name beside one as at the last derive, by its id: what it is, and what of the page it covers. */
	marks = new Map<string, { key: string; box: Bounds }>();
	besides = new Map<string, { key: string; box: Bounds }>();
	/**
	 * Each line's names as last set, by the id of the entity it is named by: the very line and
	 * the rule they were set by, the names, what of the page they took, and what of the page
	 * setting them read. They are kept while nothing they read changes.
	 */
	placed = new Map<string, Placed>();
}

/** A line's names as set, with what they were set from and what of the page that read. */
interface Placed {
	line: NamedLine;
	rule: string;
	rank: number;
	items: LabelItem[];
	boxes: Bounds[];
	reads: Bounds;
}

type Point = { x: number; y: number };

/**
 * The lines of the rivers named, each as kept where its course, the land, the tilt, its name
 * and where it holds on are the very same, and made afresh otherwise.
 */
export function riverLines(
	held: readonly { id: string; course: Watercourse; x: number; y: number }[],
	names: Readonly<Record<string, string>>,
	ground: CourseGround,
	ownOf: (course: Watercourse) => string | undefined,
	cache: LineLabelCache,
): NamedLine[] {
	const now: LineLabelCache['rivers'] = new Map();
	const lines = held.flatMap(({ id, course, x, y }) => {
		const text = names[id];
		if (!text) return [];
		const own = ownOf(course);
		const last = cache.rivers.get(id);
		const same =
			last !== undefined &&
			last.course === course &&
			last.ground.land === ground.land &&
			last.ground.quantumM === ground.quantumM &&
			last.ground.liftPerM === ground.liftPerM &&
			last.text === text &&
			last.near?.x === x &&
			last.near?.y === y &&
			last.own === own;
		const line = same ? last.line : courseLine(id, text, course, ground, { x, y }, own);
		now.set(id, { course, ground, text, near: { x, y }, ...(own ? { own } : {}), line });
		return [line];
	});
	cache.rivers = now;
	return lines;
}

/**
 * The lines of the roads named, each as kept where its drawn line, the tilt, its name and its
 * class are the very same, and made afresh otherwise.
 */
export function roadLines(
	named: readonly {
		entityId: string;
		text: string;
		classId: string;
		item: LineItem;
		own: string;
	}[],
	liftPerM: number,
	cache: LineLabelCache,
): NamedLine[] {
	const now: LineLabelCache['roads'] = new Map();
	const lines = named.map(({ entityId, text, classId, item, own }) => {
		const last = cache.roads.get(entityId);
		const same =
			last !== undefined &&
			last.item === item &&
			last.liftPerM === liftPerM &&
			last.text === text &&
			last.classId === classId &&
			last.own === own;
		const line = same ? last.line : routeLine(entityId, text, classId, item, liftPerM, own);
		now.set(entityId, { item, liftPerM, text, classId, own, line });
		return line;
	});
	cache.roads = now;
	return lines;
}

/** What a river's course is drawn on: its name runs only where the land is. */
export interface CourseGround {
	/** The coastline, in world units. */
	land: Paths64;
	quantumM: number;
	liftPerM: number;
}

/**
 * A river's name runs along its course's water where it is drawn: the wet part of it on land,
 * each stretch of it between lakes and the sea, lifted by the water's level.
 */
export function courseLine(
	id: string,
	text: string,
	course: Watercourse,
	{ land, quantumM, liftPerM }: CourseGround,
	near?: { x: number; y: number },
	own?: string,
): NamedLine {
	const stretches: LineStretch[] = [];
	let nearest = Number.POSITIVE_INFINITY;
	let nearAt: { x: number; y: number } | undefined;
	const wet = wetOf(course);
	let points: number[] = [];
	let heightsM: number[] = [];
	let halvesM: number[] = [];
	const close = () => {
		if (points.length >= 4) {
			stretches.push({
				points: Float64Array.from(points),
				heightsM: Float64Array.from(heightsM),
				halvesM: Float64Array.from(halvesM),
			});
		}
		points = [];
		heightsM = [];
		halvesM = [];
	};
	for (let i = wet?.from ?? 0; wet && i <= wet.to; i++) {
		const x = course.course[i * 2] ?? 0;
		const y = course.course[i * 2 + 1] ?? 0;
		if (!regionAt(land, x / quantumM, y / quantumM)) {
			close();
			continue;
		}
		const level = course.levels[i] ?? 0;
		points.push(x, y - level * liftPerM);
		heightsM.push(level);
		halvesM.push(course.halves[i] ?? 0);
		if (near) {
			const apart = (x - near.x) * (x - near.x) + (y - near.y) * (y - near.y);
			if (apart < nearest) {
				nearest = apart;
				nearAt = { x, y: y - level * liftPerM };
			}
		}
	}
	close();
	return {
		id,
		text,
		classId: 'watercourse',
		stretches,
		...(nearAt ? { near: nearAt } : {}),
		...(own ? { own } : {}),
	};
}

/**
 * A road's name runs along its line where it is drawn over land, each stretch of it in sight,
 * beside its ink and the paper round it.
 */
export function routeLine(
	id: string,
	text: string,
	classId: string,
	{ runs, look }: LineItem,
	liftPerM: number,
	own?: string,
): NamedLine {
	const halfM = look.widthM / 2 + (look.rim?.widthM ?? 0);
	return {
		id,
		text,
		classId,
		stretches: runs.map((run) => ({
			points: runOnPage(run, liftPerM),
			heightsM: run.heightsM,
			halvesM: new Float64Array(run.heightsM.length).fill(halfM),
		})),
		...(own ? { own } : {}),
	};
}

/**
 * A stretch as it runs left to right, or down the page where its ends stand level: a name is
 * set the same whichever way its line was drawn.
 */
function rightward(stretch: LineStretch): LineStretch {
	const { points, heightsM, halvesM } = stretch;
	const last = points.length - 2;
	const firstX = points[0] ?? 0;
	const lastX = points[last] ?? 0;
	const forward =
		firstX < lastX || (firstX === lastX && (points[1] ?? 0) <= (points[last + 1] ?? 0));
	if (forward) return stretch;
	const count = Math.floor(points.length / 2);
	const flipped = new Float64Array(count * 2);
	for (let i = 0; i < count; i++) {
		flipped[i * 2] = points[(count - 1 - i) * 2] ?? 0;
		flipped[i * 2 + 1] = points[(count - 1 - i) * 2 + 1] ?? 0;
	}
	return {
		points: flipped,
		heightsM: Float64Array.from({ length: count }, (_, i) => heightsM[count - 1 - i] ?? 0),
		halvesM: Float64Array.from({ length: count }, (_, i) => halvesM[count - 1 - i] ?? 0),
	};
}

/** A line walked in steps of `stepM` and eased over `easeSteps` of them to either side. */
function walked(stretch: LineStretch, stepM: number, easeSteps: number): Walked | undefined {
	const { points, heightsM, halvesM } = rightward(stretch);
	const count = Math.floor(points.length / 2);
	if (count < 2) return undefined;
	const along = new Float64Array(count);
	for (let i = 1; i < count; i++) {
		const dx = (points[i * 2] ?? 0) - (points[i * 2 - 2] ?? 0);
		const dy = (points[i * 2 + 1] ?? 0) - (points[i * 2 - 1] ?? 0);
		along[i] = (along[i - 1] ?? 0) + Math.sqrt(dx * dx + dy * dy);
	}
	const steps = Math.floor((along[count - 1] ?? 0) / stepM) + 1;
	if (steps < 2) return undefined;
	const rawX = new Float64Array(steps);
	const rawY = new Float64Array(steps);
	const heights = new Float64Array(steps);
	const halves = new Float64Array(steps);
	let at = 0;
	for (let k = 0; k < steps; k++) {
		const distance = k * stepM;
		while (at < count - 2 && (along[at + 1] ?? 0) < distance) at++;
		const span = (along[at + 1] ?? 0) - (along[at] ?? 0);
		const t = span > 0 ? Math.min(1, (distance - (along[at] ?? 0)) / span) : 0;
		const lerp = (values: ArrayLike<number>, stride: number, offset: number) =>
			(values[at * stride + offset] ?? 0) +
			((values[(at + 1) * stride + offset] ?? 0) - (values[at * stride + offset] ?? 0)) * t;
		rawX[k] = lerp(points, 2, 0);
		rawY[k] = lerp(points, 2, 1);
		heights[k] = lerp(heightsM, 1, 0);
		halves[k] = lerp(halvesM, 1, 0);
	}
	// Eased over a window that shrinks toward the ends, so each end stays where it is.
	const sumX = new Float64Array(steps + 1);
	const sumY = new Float64Array(steps + 1);
	for (let k = 0; k < steps; k++) {
		sumX[k + 1] = (sumX[k] ?? 0) + (rawX[k] ?? 0);
		sumY[k + 1] = (sumY[k] ?? 0) + (rawY[k] ?? 0);
	}
	const xs = new Float64Array(steps);
	const ys = new Float64Array(steps);
	for (let k = 0; k < steps; k++) {
		const reach = Math.min(easeSteps, k, steps - 1 - k);
		const width = 2 * reach + 1;
		xs[k] = ((sumX[k + reach + 1] ?? 0) - (sumX[k - reach] ?? 0)) / width;
		ys[k] = ((sumY[k + reach + 1] ?? 0) - (sumY[k - reach] ?? 0)) / width;
	}
	return { xs, ys, heights, halves };
}

/** Every stretch of a walked line that holds a name this many steps long, scored. */
function stretchesOf(
	walk: Walked,
	walkIndex: number,
	span: number,
	rule: LineLabelStyle,
	near: { x: number; y: number } | undefined,
	metersPerMm: number,
): Candidate[] {
	const { xs, ys } = walk;
	// A name with nowhere it holds on stands as near the middle of its line as it can.
	const centerX = xs[Math.floor(xs.length / 2)] ?? 0;
	const centerY = ys[Math.floor(ys.length / 2)] ?? 0;
	const strayStepM = STRAY_STEP_MM * metersPerMm;
	const awayStepM = AWAY_STEP_MM * metersPerMm;
	const found: Candidate[] = [];
	for (let from = 0; from + span < xs.length; from += STRIDE_STEPS) {
		const to = from + span;
		const ax = xs[from] ?? 0;
		const ay = ys[from] ?? 0;
		const cx = (xs[to] ?? 0) - ax;
		const cy = (ys[to] ?? 0) - ay;
		if (cx === 0 || Math.abs(cy) > rule.steepest * Math.abs(cx)) continue;
		const chord = Math.sqrt(cx * cx + cy * cy);
		let stray = 0;
		for (let i = from + 1; i < to; i++) {
			const off = Math.abs(((xs[i] ?? 0) - ax) * cy - ((ys[i] ?? 0) - ay) * cx) / chord;
			if (off > stray) stray = off;
		}
		const middle = from + Math.floor(span / 2);
		const nx = (xs[middle] ?? 0) - (near?.x ?? centerX);
		const ny = (ys[middle] ?? 0) - (near?.y ?? centerY);
		const away = Math.sqrt(nx * nx + ny * ny);
		const base =
			Math.round(stray / strayStepM) * STRAY_WEIGHT +
			Math.round(Math.abs(cy / cx) / STEEP_STEP) * STEEP_WEIGHT +
			Math.round(away / awayStepM) * AWAY_WEIGHT;
		rule.sides.forEach((side, rank) => {
			found.push({ score: base + rank * SIDE_WEIGHT, walk: walkIndex, from, to, side });
		});
	}
	return found;
}

/**
 * The spacings a name is tried at, its style's own first, then closer step by step down to the
 * least its style allows.
 */
function trackingsOf({ trackingEm, leastTrackingEm = trackingEm }: LineLabelStyle): number[] {
	if (leastTrackingEm >= trackingEm) return [trackingEm];
	return Array.from(
		{ length: TRACKING_STEPS + 1 },
		(_, step) => trackingEm - ((trackingEm - leastTrackingEm) * step) / TRACKING_STEPS,
	);
}

const EMPTY: Bounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };

/** What of the page a line's stretches cover. */
function extentOf(line: NamedLine): Bounds {
	const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
	for (const { points } of line.stretches) {
		for (let k = 0; k + 1 < points.length; k += 2) {
			box.minX = Math.min(box.minX, points[k] ?? 0);
			box.maxX = Math.max(box.maxX, points[k] ?? 0);
			box.minY = Math.min(box.minY, points[k + 1] ?? 0);
			box.maxY = Math.max(box.maxY, points[k + 1] ?? 0);
		}
	}
	return box.minX <= box.maxX ? box : EMPTY;
}

/** How far a line's ink reaches to either side of it, at the most. */
function maxHalf(line: NamedLine): number {
	let most = 0;
	for (const { halvesM } of line.stretches) {
		for (let k = 0; k < halvesM.length; k++) most = Math.max(most, halvesM[k] ?? 0);
	}
	return most;
}

function grownBy({ minX, minY, maxX, maxY }: Bounds, by: number): Bounds {
	return { minX: minX - by, minY: minY - by, maxX: maxX + by, maxY: maxY + by };
}

/** The most of some values from one index to another, both in. */
function maxOf(values: ArrayLike<number>, from: number, to: number): number {
	let most = 0;
	for (let k = Math.max(0, from); k <= to && k < values.length; k++) {
		most = Math.max(most, values[k] ?? 0);
	}
	return most;
}

/** How far a name's baseline runs from its line's middle, toward the top of the page as it reads. */
function baselineOff(
	side: LineSide,
	setting: Setting,
	scale: number,
	halfM: number,
	gapM: number,
	haloM: number,
): number {
	if (side === 'on') return (-(setting.ink.minY + setting.ink.maxY) / 2) * scale;
	const clear = halfM + gapM + haloM;
	return side === 'above' ? clear - setting.ink.minY * scale : -(clear + setting.ink.maxY * scale);
}

/**
 * A name laid along a stretch of a walked line on a side of it: centered on the stretch, each
 * glyph turned to the way the line runs under it, read left to right.
 */
function laidAlong(
	walk: Walked,
	{ from, to, side }: Candidate,
	setting: Setting,
	face: Face,
	scale: number,
	gapM: number,
	haloM: number,
	liftPerM: number,
	leastBendM: number,
	fits: (box: Bounds, glyph: Turned) => boolean,
): Laid | undefined {
	const { xs, ys, heights, halves } = walk;
	const forward = (xs[to] ?? 0) >= (xs[from] ?? 0);
	const count = to - from + 1;
	const index = (k: number) => (forward ? from + k : to - k);
	const off = baselineOff(side, setting, scale, maxOf(halves, from, to), gapM, haloM);
	// The baseline: the eased line moved off it, square to the way it reads.
	const bx = new Float64Array(count);
	const by = new Float64Array(count);
	const length = new Float64Array(count);
	for (let k = 0; k < count; k++) {
		const before = index(Math.max(0, k - 1));
		const after = index(Math.min(count - 1, k + 1));
		const tx = (xs[after] ?? 0) - (xs[before] ?? 0);
		const ty = (ys[after] ?? 0) - (ys[before] ?? 0);
		const tl = Math.sqrt(tx * tx + ty * ty);
		if (tl === 0) return undefined;
		const i = index(k);
		bx[k] = (xs[i] ?? 0) + (ty / tl) * off;
		by[k] = (ys[i] ?? 0) - (tx / tl) * off;
		if (k > 0) {
			const dx = (bx[k] ?? 0) - (bx[k - 1] ?? 0);
			const dy = (by[k] ?? 0) - (by[k - 1] ?? 0);
			length[k] = (length[k - 1] ?? 0) + Math.sqrt(dx * dx + dy * dy);
		}
	}
	const total = length[count - 1] ?? 0;
	const textM = setting.advance * scale;
	if (textM > total) return undefined;
	const start = (total - textM) / 2;
	const middle = index(Math.floor(count / 2));
	const ax = xs[middle] ?? 0;
	const ay = ys[middle] ?? 0;
	const glyphs = new Float64Array(setting.glyphs.length * GLYPH_STRIDE);
	const boxes: Bounds[] = [];
	const turned: Turned[] = [];
	let segment = 0;
	for (let g = 0; g < setting.glyphs.length; g++) {
		const glyph = setting.glyphs[g] ?? 0;
		const advanceM = face.advance(glyph) * scale;
		const center = start + (setting.offsets[g] ?? 0) * scale + advanceM / 2;
		while (segment < count - 2 && (length[segment + 1] ?? 0) < center) segment++;
		const span = (length[segment + 1] ?? 0) - (length[segment] ?? 0);
		const t = span > 0 ? (center - (length[segment] ?? 0)) / span : 0;
		const dx = (bx[segment + 1] ?? 0) - (bx[segment] ?? 0);
		const dy = (by[segment + 1] ?? 0) - (by[segment] ?? 0);
		const dl = Math.sqrt(dx * dx + dy * dy);
		const ux = dl > 0 ? dx / dl : 1;
		const uy = dl > 0 ? dy / dl : 0;
		const ox = (bx[segment] ?? 0) + dx * t - (ux * advanceM) / 2;
		const oy = (by[segment] ?? 0) + dy * t - (uy * advanceM) / 2;
		const at = g * GLYPH_STRIDE;
		glyphs[at] = glyph;
		glyphs[at + 1] = ox - ax;
		glyphs[at + 2] = oy - ay;
		glyphs[at + 3] = ux;
		glyphs[at + 4] = uy;
		// The strip the glyph's part of the name covers, from its origin to the next glyph's, as
		// high as the name's ink reaches, with the halo round it: nothing stands between letters
		// a name is spaced out in. Along the baseline and down from it, turned the way it runs.
		const ink = face.box(glyph);
		const next = setting.offsets[g + 1];
		const reach = next === undefined ? advanceM : (next - (setting.offsets[g] ?? 0)) * scale;
		const left = Math.min(0, ink.minX * scale) - haloM;
		const right = Math.max(reach, ink.maxX * scale) + haloM;
		const top = -setting.ink.maxY * scale - haloM;
		const bottom = -setting.ink.minY * scale + haloM;
		const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
		for (const [along, down] of [
			[left, top],
			[right, top],
			[right, bottom],
			[left, bottom],
		] as const) {
			const x = ox + along * ux - down * uy;
			const y = oy + along * uy + down * ux;
			box.minX = Math.min(box.minX, x);
			box.minY = Math.min(box.minY, y);
			box.maxX = Math.max(box.maxX, x);
			box.maxY = Math.max(box.maxY, y);
		}
		const strip = { ox, oy, ux, uy, box: { minX: left, minY: top, maxX: right, maxY: bottom } };
		// A stretch is given up at the first glyph that bends too sharply or meets anything.
		if (g > 0 && !bendsGently(glyphs.subarray(at - GLYPH_STRIDE, at + GLYPH_STRIDE), leastBendM)) {
			return undefined;
		}
		if (!fits(box, strip)) return undefined;
		boxes.push(box);
		turned.push(strip);
	}
	const heightM = heights[middle] ?? 0;
	return { glyphs, boxes, turned, x: ax, y: ay + heightM * liftPerM, heightM };
}

/** Whether a segment comes within `apart` of a glyph's box, read in the glyph's own frame. */
function segmentMeets([ax, ay, bx, by]: Segment, glyph: Turned, apart: number): boolean {
	const { ox, oy, ux, uy, box } = glyph;
	// The segment along the glyph's baseline and down from it.
	const aAlong = (ax - ox) * ux + (ay - oy) * uy;
	const aDown = (ay - oy) * ux - (ax - ox) * uy;
	const bAlong = (bx - ox) * ux + (by - oy) * uy;
	const bDown = (by - oy) * ux - (bx - ox) * uy;
	const near = {
		minX: box.minX - apart,
		minY: box.minY - apart,
		maxX: box.maxX + apart,
		maxY: box.maxY + apart,
	};
	return lengthInside(aAlong, aDown, bAlong, bDown, near) > 0;
}

/** A line's own segments as drawn, every stretch of it, sorted into cells: kept with the line. */
function ownSegments(
	line: NamedLine,
	cellM: number,
	extent: Bounds,
	cache: LineLabelCache,
): { segments: Segment[]; cells: Near } {
	const kept = cache.own.get(line);
	if (kept?.cellM === cellM) return kept;
	const segments: Segment[] = [];
	const cells = new Near(cellM, extent);
	for (const { points } of line.stretches) {
		for (let k = 0; k + 3 < points.length; k += 2) {
			const segment = [
				points[k] ?? 0,
				points[k + 1] ?? 0,
				points[k + 2] ?? 0,
				points[k + 3] ?? 0,
			] as const;
			const [ax, ay, bx, by] = segment;
			cells.add(
				segments.length,
				Math.min(ax, bx),
				Math.min(ay, by),
				Math.max(ax, bx),
				Math.max(ay, by),
			);
			segments.push(segment);
		}
	}
	const own = { cellM, segments, cells };
	cache.own.set(line, own);
	return own;
}

/** Whether any of a line's own segments comes within `apart` of a glyph's box, whose bounds on the page are `page`. */
function lineMeets(
	own: { segments: readonly Segment[]; cells: Near },
	glyph: Turned,
	page: Bounds,
	apart: number,
): boolean {
	let met = false;
	own.cells.visit(
		{
			minX: page.minX - apart,
			minY: page.minY - apart,
			maxX: page.maxX + apart,
			maxY: page.maxY + apart,
		},
		(index) => {
			const segment = own.segments[index];
			if (!met && segment && segmentMeets(segment, glyph, apart)) met = true;
		},
	);
	return met;
}

/**
 * Whether a name bends round no tighter a radius than `leastM`: each two glyphs side by side
 * turn from each other by at most the angle that radius turns over the distance between them.
 * For an angle that small its cosine is one less half its square, so no trigonometry is read.
 */
function bendsGently(glyphs: Float64Array, leastM: number): boolean {
	for (let at = GLYPH_STRIDE; at < glyphs.length; at += GLYPH_STRIDE) {
		const before = at - GLYPH_STRIDE;
		const dx = (glyphs[at + 1] ?? 0) - (glyphs[before + 1] ?? 0);
		const dy = (glyphs[at + 2] ?? 0) - (glyphs[before + 2] ?? 0);
		const turn =
			(glyphs[at + 3] ?? 1) * (glyphs[before + 3] ?? 1) +
			(glyphs[at + 4] ?? 0) * (glyphs[before + 4] ?? 0);
		if (turn < 1 - (dx * dx + dy * dy) / (2 * leastM * leastM)) return false;
	}
	return true;
}

function labelItem(
	id: string,
	line: NamedLine,
	rule: LineLabelStyle,
	faceId: FaceId,
	emM: number,
	haloM: number,
	laid: Laid,
	liftPerM: number,
): LabelItem {
	const halo = { color: rule.halo.color, widthM: haloM, opacity: rule.halo.opacity };
	const anchorY = laid.y - laid.heightM * liftPerM;
	const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
	for (const box of laid.boxes) {
		bounds.minX = Math.min(bounds.minX, box.minX - laid.x);
		bounds.minY = Math.min(bounds.minY, box.minY - anchorY);
		bounds.maxX = Math.max(bounds.maxX, box.maxX - laid.x);
		bounds.maxY = Math.max(bounds.maxY, box.maxY - anchorY);
	}
	const key = new Fingerprint()
		.addString(line.text)
		.addString(faceId)
		.addNumber(emM)
		.addString(rule.color)
		.addString(halo.color)
		.addNumber(halo.widthM)
		.addNumber(halo.opacity)
		.addNumber(laid.x)
		.addNumber(laid.y)
		.addNumber(laid.heightM);
	for (const value of laid.glyphs) key.addNumber(value);
	return {
		id,
		provenance: [line.id],
		key: key.digest(),
		text: line.text,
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

/**
 * The names of lines, each set along its line where the scene draws it, clear of the marks
 * and names already taken, and where it can of the roads and water in `crossings` but its own.
 * A line with no name, no stretch or no label in the style has none.
 */
export function lineLabels(
	lines: readonly NamedLine[],
	taken: Taken,
	style: LabelStyle,
	faces: FaceSet,
	view: LabelView,
	cache: LineLabelCache,
	crossings?: Crossings,
	typeface: Typeface = DEFAULT_TYPEFACE,
): LabelItem[] {
	const { metersPerMm, liftPerM, extent } = view;
	const cellM = CELL_MM * metersPerMm;
	const markNear = new Near(cellM, extent);
	const marks = taken.marks.map((mark, index) => {
		const reach = markReachM(mark);
		const x = mark.x;
		const y = mark.y - mark.heightM * liftPerM;
		markNear.add(index, x - reach, y - reach, x + reach, y + reach);
		return { x, y, reach };
	});
	const setNear = new Near(cellM, extent);
	const set: Bounds[] = [];
	const take = (box: Bounds) => {
		setNear.add(set.length, box.minX, box.minY, box.maxX, box.maxY);
		set.push(box);
	};
	for (const { x, y, heightM, bounds } of taken.labels) {
		const drawnY = y - heightM * liftPerM;
		take({
			minX: x + bounds.minX,
			minY: drawnY + bounds.minY,
			maxX: x + bounds.maxX,
			maxY: drawnY + bounds.maxY,
		});
	}
	const spacingM = style.spacingMm * metersPerMm;
	// Everything kept was worked out in one view, under one spacing, in one set of faces and
	// against one gathering of roads and water: under others none of it holds.
	const madeIn = [
		metersPerMm,
		liftPerM,
		extent.minX,
		extent.minY,
		extent.maxX,
		extent.maxY,
		style.spacingMm,
		typeface,
	].join('\n');
	if (cache.madeIn !== madeIn || cache.faces !== faces || cache.crossings !== crossings) {
		cache.placed = new Map();
		cache.marks = new Map();
		cache.besides = new Map();
		cache.madeIn = madeIn;
		cache.faces = faces;
		cache.crossings = crossings;
	}
	// What changed since the last derive, and where on the page: roads or water that came or
	// went, marks and names beside them that came, went or changed, names along lines gone or
	// now set in another turn, and, as each line is set, names along lines that came out
	// otherwise. A line nothing near which changed keeps the names it had.
	const changed = new Near(cellM, extent);
	let changes = 0;
	const change = ({ minX, minY, maxX, maxY }: Bounds) => {
		changed.add(changes++, minX, minY, maxX, maxY);
	};
	const meets = (box: Bounds): boolean => {
		let met = false;
		changed.visit(box, () => {
			met = true;
		});
		return met;
	};
	for (const box of crossings?.lastChanged ?? []) change(box);
	const differ = (
		last: ReadonlyMap<string, { key: string; box: Bounds }>,
		now: ReadonlyMap<string, { key: string; box: Bounds }>,
	) => {
		for (const [id, { key, box }] of now) {
			const before = last.get(id);
			if (before?.key === key) continue;
			change(box);
			if (before) change(before.box);
		}
		for (const [id, { box }] of last) if (!now.has(id)) change(box);
	};
	const marksNow = new Map(
		taken.marks.map(({ id, key }, index) => {
			const mark = marks[index];
			const reach = mark?.reach ?? 0;
			const x = mark?.x ?? 0;
			const y = mark?.y ?? 0;
			return [
				id,
				{
					key: key ?? '',
					box: { minX: x - reach, minY: y - reach, maxX: x + reach, maxY: y + reach },
				},
			];
		}),
	);
	const besidesNow = new Map(
		taken.labels.map(({ id, key }, index) => [id, { key, box: set[index] ?? EMPTY }]),
	);
	differ(cache.marks, marksNow);
	differ(cache.besides, besidesNow);
	cache.marks = marksNow;
	cache.besides = besidesNow;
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
		markNear.visit(box, (index) => {
			const mark = marks[index];
			if (free && mark && meetsCircle(box, mark.x, mark.y, mark.reach)) free = false;
		});
		if (!free) return false;
		const reach = {
			minX: box.minX - spacingM,
			minY: box.minY - spacingM,
			maxX: box.maxX + spacingM,
			maxY: box.maxY + spacingM,
		};
		setNear.visit(reach, (index) => {
			const other = set[index];
			if (free && other && meetsBox(box, other, spacingM)) free = false;
		});
		return free;
	};
	const named = lines
		.flatMap((line) => {
			const rule = style.lines[line.classId];
			return rule && line.text ? [{ line, rule }] : [];
		})
		.sort((a, b) => a.rule.rank - b.rule.rank || (a.line.id < b.line.id ? -1 : 1));
	// A line gone, or now set in another turn, no longer bars the names set after it where its stood.
	const turns = new Map(named.map(({ line, rule }) => [line.id, rule.rank]));
	for (const [id, last] of cache.placed) {
		if (turns.get(id) !== last.rank) for (const box of last.boxes) change(box);
	}
	const rules = new Map(
		Object.entries(style.lines).map(([id, rule]) => [id, JSON.stringify(rule)]),
	);
	const placedNow = new Map<string, Placed>();
	const stepM = STEP_MM * metersPerMm;
	const easeSteps = Math.round(EASE_MM / STEP_MM);
	const settings = new Map<string, Setting>();
	const items: LabelItem[] = [];
	const leastBendM = LEAST_BEND_MM * metersPerMm;
	/**
	 * A line's name set as many times as it is wanted, each on the first stretch that holds it
	 * clear and that nothing crosses, or else on the first that holds it clear, apart from the
	 * others by half the distance it repeats at. Each is taken as it is set.
	 */
	const placeAlong = (
		line: NamedLine,
		walks: readonly Walked[],
		setting: Setting,
		face: Face,
		scale: number,
		gapM: number,
		haloM: number,
		wanted: number,
		apartM: number,
		rule: LineLabelStyle,
	): Laid[] => {
		const span = Math.ceil((setting.advance * scale * (1 + 2 * END_ROOM)) / stepM);
		const own = ownSegments(line, cellM, extent, cache);
		// Scored once for each span, rule and scale a line is set at: nothing else is read.
		const key = `${metersPerMm}\n${span}\n${rule.steepest}\n${rule.sides.join(',')}`;
		let scored = cache.scored.get(line);
		if (!scored) {
			scored = new Map();
			cache.scored.set(line, scored);
		}
		let candidates = scored.get(key);
		if (!candidates) {
			candidates = walks
				.flatMap((walk, index) => stretchesOf(walk, index, span, rule, line.near, metersPerMm))
				.sort((a, b) => a.score - b.score || a.walk - b.walk || a.from - b.from);
			scored.set(key, candidates);
		}
		const placed: { laid: Laid; x: number; y: number }[] = [];
		while (placed.length < wanted) {
			let chosen: { laid: Laid; x: number; y: number } | undefined;
			let crossed: typeof chosen;
			let tried = 0;
			for (const candidate of candidates) {
				if (tried >= TRIES) break;
				const walk = walks[candidate.walk];
				if (!walk) continue;
				const middle = Math.floor((candidate.from + candidate.to) / 2);
				const x = walk.xs[middle] ?? 0;
				const y = walk.ys[middle] ?? 0;
				const near = (other: { x: number; y: number }) =>
					(other.x - x) * (other.x - x) + (other.y - y) * (other.y - y) < apartM * apartM;
				if (placed.some(near)) continue;
				tried += 1;
				const beside = candidate.side !== 'on';
				const halfM = maxOf(walk.halves, candidate.from, candidate.to);
				const laid = laidAlong(
					walk,
					candidate,
					setting,
					face,
					scale,
					gapM,
					haloM,
					liftPerM,
					leastBendM,
					(box, glyph) => clear(box) && !(beside && lineMeets(own, glyph, box, halfM)),
				);
				if (!laid) continue;
				const across = laid.boxes.some((box, g) => {
					const glyph = laid.turned[g];
					return (
						glyph !== undefined &&
						crossings?.any(box, line.own, (segment) => segmentMeets(segment, glyph, 0)) === true
					);
				});
				if (!across) {
					chosen = { laid, x, y };
					break;
				}
				crossed ??= { laid, x, y };
			}
			const pick = chosen ?? crossed;
			if (!pick) break;
			for (const box of pick.laid.boxes) take(box);
			placed.push(pick);
		}
		return placed.map(({ laid }) => laid);
	};
	for (const { line, rule } of named) {
		const faceId = faceIdOf(typeface, rule.face);
		const face = faces.get(faceId);
		if (!face) continue;
		const ruleKey = rules.get(line.classId) ?? '';
		const last = cache.placed.get(line.id);
		if (
			last?.line === line &&
			last.rule === ruleKey &&
			last.rank === rule.rank &&
			!meets(last.reads)
		) {
			for (const box of last.boxes) take(box);
			items.push(...last.items);
			placedNow.set(line.id, last);
			continue;
		}
		const emM = rule.sizePt * MM_PER_PT * metersPerMm;
		const scale = emM / face.unitsPerEm;
		const haloM = rule.halo.widthMm * metersPerMm;
		const gapM = rule.gapMm * metersPerMm;
		// In the order their left ends stand, so the order the line gives them in counts for nothing.
		const kept = cache.walks.get(line);
		const walks =
			kept?.stepM === stepM
				? kept.walks
				: line.stretches
						.flatMap((stretch) => walked(stretch, stepM, easeSteps) ?? [])
						.sort((a, b) => (a.xs[0] ?? 0) - (b.xs[0] ?? 0) || (a.ys[0] ?? 0) - (b.ys[0] ?? 0));
		if (kept?.stepM !== stepM) cache.walks.set(line, { stepM, walks });
		const lengthM = walks.reduce((sum, walk) => sum + (walk.xs.length - 1) * stepM, 0);
		const repeatM = rule.repeatMm * metersPerMm;
		const wanted = Math.max(1, Math.floor(lengthM / repeatM));
		const own: LabelItem[] = [];
		const boxes: Bounds[] = [];
		// Spaced as its style says where its line has room, closer step by step where it has not.
		for (const trackingEm of trackingsOf(rule)) {
			const setting = setIn(face, line.text, settings, settings, trackingEm);
			const placed = placeAlong(
				line,
				walks,
				setting,
				face,
				scale,
				gapM,
				haloM,
				wanted,
				repeatM / 2,
				rule,
			);
			placed.forEach((laid, index) => {
				const repeat = index > 0 ? `${REPEAT_SEPARATOR}${index + 1}` : '';
				own.push(
					labelItem(
						`${LABEL_PREFIX}${line.id}${repeat}`,
						line,
						rule,
						faceId,
						emM,
						haloM,
						laid,
						liftPerM,
					),
				);
				boxes.push(...laid.boxes);
			});
			if (placed.length > 0) break;
		}
		items.push(...own);
		const reach = maxHalf(line) + gapM + 2 * haloM + READ_EMS * emM + spacingM;
		const reads = grownBy(extentOf(line), reach);
		placedNow.set(line.id, { line, rule: ruleKey, rank: rule.rank, items: own, boxes, reads });
		const same =
			last !== undefined &&
			last.items.length === own.length &&
			last.items.every((item, k) => item.id === own[k]?.id && item.key === own[k]?.key);
		if (!same) {
			for (const box of last?.boxes ?? []) change(box);
			for (const box of boxes) change(box);
		}
	}
	cache.placed = placedNow;
	return items;
}
