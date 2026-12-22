// Names set along lines (PLAN D81): a river's along its course, a road's along its way. A name runs along the
// straightest stretch of its line that holds it, near where it holds on, read left to right
// and never steeper than its style allows, beside the line or over it; a long line has its
// name again further along. Names along lines are set after every name beside a mark, by
// rank and then by id, each clear of every mark, of every name set before it and of its own
// line; a line none of whose stretches holds its name clear has none. Where its style says, a
// name with no room at its size is set smaller step by step, and may run on past its line's ends.
import type { LabelStyle, LineLabelStyle, LineSide } from '@map/packs';
import {
	type Bounds,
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
import { type Laid, laidAlong, maxOf, segmentMeets, type Turned, type Walked } from './label-along';
import { heldAt, type LabelOverride, type LabelOverrides, sizeScaleOf } from './label-overrides';
import {
	boxesBefore,
	boxRound,
	Changes,
	type Crossings,
	grown,
	LABEL_PREFIX,
	type LabelView,
	MM_PER_PT,
	meetsBox,
	meetsCircle,
	type NamesBefore,
	Near,
	NearBoxes,
	type Segment,
	type SetBefore,
	type Setting,
	SIZE_EPSILON_PT,
	SMALLER_BY,
	setIn,
} from './label-room';
import { regionAt } from './rings';
import { sameItems } from './same-items';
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
	/**
	 * Where on the page its name was put by hand, on its line: it is set there, before every
	 * other name and whatever else is there, and only its repeats find their own places.
	 */
	heldAt?: { x: number; y: number };
	/** Every size its name is set at, as a share of the size its style gives it there. */
	sizeScale?: number;
	/** The key its own segments go by among the roads and water names keep off, which it may run beside. */
	own?: string;
}

/**
 * What names along lines keep clear of besides one another: the marks, and the names set before
 * them, across areas and beside marks, each by what of the page its glyphs cover where it says.
 */
export interface Taken extends NamesBefore {
	marks: readonly MarkItem[];
}

/** A stretch of a walked line a name may run along, on a side of it. */
interface Candidate {
	score: number;
	walk: number;
	from: number;
	to: number;
	side: LineSide;
	/** Where its side stands in its style's list. */
	rank: number;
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
			override?: LabelOverride;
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
			override?: LabelOverride;
			line: NamedLine;
		}
	>();
	/** Each line's name put by hand as last laid, by the id of the entity it is named by. */
	held = new Map<string, HeldAlong>();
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
	/** The marks and the names beside them as the last derive was given them: lists of the very same things changed nothing. */
	marksGiven: readonly MarkItem[] = [];
	besidesGiven: readonly SetBefore[] = [];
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
	overrides: LabelOverrides = {},
): NamedLine[] {
	const now: LineLabelCache['rivers'] = new Map();
	const lines = held.flatMap(({ id, course, x, y }) => {
		const text = names[id];
		if (!text) return [];
		const own = ownOf(course);
		const override = overrides[id];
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
			last.own === own &&
			sameAlong(last.override, override);
		const line = same ? last.line : courseLine(id, text, course, ground, { x, y }, own, override);
		now.set(id, {
			course,
			ground,
			text,
			near: { x, y },
			...(own ? { own } : {}),
			...(override ? { override } : {}),
			line,
		});
		return [line];
	});
	cache.rivers = now;
	return lines;
}

/** Whether two labels' overrides set a line's name alike: as large, and put at the same point if at all. */
function sameAlong(a: LabelOverride | undefined, b: LabelOverride | undefined): boolean {
	const at = heldAt(a?.held);
	const bt = heldAt(b?.held);
	return sizeScaleOf(a) === sizeScaleOf(b) && at?.x === bt?.x && at?.y === bt?.y;
}

/** What a line's name was put by hand and sized to, as its line carries it. */
function alongOf(
	override: LabelOverride | undefined,
	heldOn: { x: number; y: number } | undefined,
): Pick<NamedLine, 'heldAt' | 'sizeScale'> {
	const scale = sizeScaleOf(override);
	return { ...(heldOn ? { heldAt: heldOn } : {}), ...(scale === 1 ? {} : { sizeScale: scale }) };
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
	overrides: LabelOverrides = {},
): NamedLine[] {
	const now: LineLabelCache['roads'] = new Map();
	const lines = named.map(({ entityId, text, classId, item, own }) => {
		const override = overrides[entityId];
		const last = cache.roads.get(entityId);
		const same =
			last !== undefined &&
			last.item === item &&
			last.liftPerM === liftPerM &&
			last.text === text &&
			last.classId === classId &&
			last.own === own &&
			sameAlong(last.override, override);
		const line = same
			? last.line
			: routeLine(entityId, text, classId, item, liftPerM, own, override);
		now.set(entityId, {
			item,
			liftPerM,
			text,
			classId,
			own,
			...(override ? { override } : {}),
			line,
		});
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
	override?: LabelOverride,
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
	const putAt = heldAt(override?.held);
	return {
		id,
		text,
		classId: 'watercourse',
		stretches,
		...(nearAt ? { near: nearAt } : {}),
		...alongOf(override, putAt && nearestOnLine(stretches, putAt, liftPerM)),
		...(own ? { own } : {}),
	};
}

/**
 * The point of a line's stretches nearest a point of the ground, by the ground under each, where
 * it is drawn on the page. A name put on a line by hand is set there.
 */
function nearestOnLine(
	stretches: readonly LineStretch[],
	at: { x: number; y: number },
	liftPerM: number,
): { x: number; y: number } | undefined {
	const on = nearestPoint(stretches, at, liftPerM);
	return on && { x: on.x, y: on.y };
}

/**
 * The point of a line's stretches nearest a point of the ground, by the ground under each, or
 * with no lift a point of the page, by where each is drawn: that point where it is drawn on the
 * page, with the height of the ground under it.
 */
function nearestPoint(
	stretches: readonly LineStretch[],
	at: { x: number; y: number },
	liftPerM: number,
): { x: number; y: number; heightM: number } | undefined {
	let nearest = Number.POSITIVE_INFINITY;
	let on: { x: number; y: number; heightM: number } | undefined;
	for (const { points, heightsM } of stretches) {
		for (let k = 0; k + 1 < points.length; k += 2) {
			const x = points[k] ?? 0;
			const y = points[k + 1] ?? 0;
			const heightM = heightsM[k / 2] ?? 0;
			const dx = x - at.x;
			const dy = y + heightM * liftPerM - at.y;
			const apart = dx * dx + dy * dy;
			if (apart < nearest) {
				nearest = apart;
				on = { x, y, heightM };
			}
		}
	}
	return on;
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
	override?: LabelOverride,
): NamedLine {
	const halfM = look.widthM / 2 + (look.rim?.widthM ?? 0);
	const stretches = runs.map((run) => ({
		points: runOnPage(run, liftPerM),
		heightsM: run.heightsM,
		halvesM: new Float64Array(run.heightsM.length).fill(halfM),
	}));
	const putAt = heldAt(override?.held);
	const heldOn = putAt && nearestOnLine(stretches, putAt, liftPerM);
	return { id, text, classId, stretches, ...alongOf(override, heldOn), ...(own ? { own } : {}) };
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

/**
 * A walk run on straight past both its ends by so many steps, each end's last step taken again
 * and again, with the height and the ink of its end: where a name may run on past its line.
 */
function runOn(walk: Walked, steps: number): Walked {
	const count = walk.xs.length;
	const last = count - 1;
	const total = count + steps * 2;
	const xs = new Float64Array(total);
	const ys = new Float64Array(total);
	const heights = new Float64Array(total);
	const halves = new Float64Array(total);
	const firstDx = (walk.xs[1] ?? 0) - (walk.xs[0] ?? 0);
	const firstDy = (walk.ys[1] ?? 0) - (walk.ys[0] ?? 0);
	const lastDx = (walk.xs[last] ?? 0) - (walk.xs[last - 1] ?? 0);
	const lastDy = (walk.ys[last] ?? 0) - (walk.ys[last - 1] ?? 0);
	for (let k = 0; k < total; k++) {
		const at = k - steps;
		if (at < 0) {
			xs[k] = (walk.xs[0] ?? 0) + firstDx * at;
			ys[k] = (walk.ys[0] ?? 0) + firstDy * at;
			heights[k] = walk.heights[0] ?? 0;
			halves[k] = walk.halves[0] ?? 0;
		} else if (at > last) {
			const past = at - last;
			xs[k] = (walk.xs[last] ?? 0) + lastDx * past;
			ys[k] = (walk.ys[last] ?? 0) + lastDy * past;
			heights[k] = walk.heights[last] ?? 0;
			halves[k] = walk.halves[last] ?? 0;
		} else {
			xs[k] = walk.xs[at] ?? 0;
			ys[k] = walk.ys[at] ?? 0;
			heights[k] = walk.heights[at] ?? 0;
			halves[k] = walk.halves[at] ?? 0;
		}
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
			found.push({ score: base + rank * SIDE_WEIGHT, walk: walkIndex, from, to, side, rank });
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

/**
 * The sizes a line's name is tried at: its style's own, then each `SMALLER_BY` of the one
 * before, and its style's smallest last, which the steps rarely land on.
 */
function sizesOf({ sizePt, smallestPt }: LineLabelStyle, scale = 1): number[] {
	const own = sizePt * scale;
	const least = smallestPt ?? own;
	const sizes = [own];
	for (let size = own * SMALLER_BY; size >= least - SIZE_EPSILON_PT; size *= SMALLER_BY) {
		sizes.push(size);
	}
	if ((sizes[sizes.length - 1] ?? own) > least + SIZE_EPSILON_PT) sizes.push(least);
	return sizes;
}

/** A line's stretches walked in steps of `stepM`, in the order their left ends stand: kept with the line. */
function walksOf(line: NamedLine, stepM: number, cache: LineLabelCache): Walked[] {
	const kept = cache.walks.get(line);
	if (kept?.stepM === stepM) return kept.walks;
	const easeSteps = Math.round(EASE_MM / STEP_MM);
	// In the order their left ends stand, so the order the line gives them in counts for nothing.
	const walks = line.stretches
		.flatMap((stretch) => walked(stretch, stepM, easeSteps) ?? [])
		.sort((a, b) => (a.xs[0] ?? 0) - (b.xs[0] ?? 0) || (a.ys[0] ?? 0) - (b.ys[0] ?? 0));
	cache.walks.set(line, { stepM, walks });
	return walks;
}

/** A line's walks run on past their ends as far as its style lets its name run on. */
function runOnWalks(walks: readonly Walked[], rule: LineLabelStyle): readonly Walked[] {
	const runOnSteps = Math.round((rule.runOnMm ?? 0) / STEP_MM);
	return runOnSteps > 0 ? walks.map((walk) => runOn(walk, runOnSteps)) : walks;
}

/** A line's name put by hand, as laid: where, at what size and spacing, and its label. */
export interface HeldAlong {
	line: NamedLine;
	laid: Laid;
	/** The middle of the stretch it runs along: the line's other names keep their distance from it. */
	x: number;
	y: number;
	sizePt: number;
	trackingEm: number;
	item: LabelItem;
}

/**
 * Every stretch of a walked line that holds a name this many steps long and runs no steeper than
 * its style allows, the one whose middle lies nearest a point of the page first, each on every
 * side its style lists, the first listed first.
 */
function stretchesNearest(
	walks: readonly Walked[],
	span: number,
	rule: LineLabelStyle,
	at: { x: number; y: number },
): Candidate[] {
	const found: Candidate[] = [];
	walks.forEach(({ xs, ys }, walk) => {
		for (let from = 0; from + span < xs.length; from += STRIDE_STEPS) {
			const to = from + span;
			const cx = (xs[to] ?? 0) - (xs[from] ?? 0);
			const cy = (ys[to] ?? 0) - (ys[from] ?? 0);
			if (cx === 0 || Math.abs(cy) > rule.steepest * Math.abs(cx)) continue;
			const middle = from + Math.floor(span / 2);
			const dx = (xs[middle] ?? 0) - at.x;
			const dy = (ys[middle] ?? 0) - at.y;
			const away = dx * dx + dy * dy;
			rule.sides.forEach((side, rank) => {
				found.push({ score: away, walk, from, to, side, rank });
			});
		}
	});
	return found.sort(
		(a, b) => a.score - b.score || a.rank - b.rank || a.walk - b.walk || a.from - b.from,
	);
}

/**
 * A line's name laid as near the point of its line it was put at as the line lets it, whatever
 * else is there: centered on the stretch whose middle lies nearest that point, on the first side
 * its style lists that keeps it off its own line, at its own size and spacing, or where no
 * stretch near holds it so, closer and then smaller step by step, as a name set by itself is.
 */
function layHeld(
	line: NamedLine,
	at: { x: number; y: number },
	rule: LineLabelStyle,
	face: Face,
	faceId: FaceId,
	view: LabelView,
	cache: LineLabelCache,
	settings: Map<string, Setting>,
): HeldAlong | undefined {
	const { metersPerMm, liftPerM, extent } = view;
	const stepM = STEP_MM * metersPerMm;
	const along = runOnWalks(walksOf(line, stepM, cache), rule);
	const own = ownSegments(line, CELL_MM * metersPerMm, extent, cache);
	const haloM = rule.halo.widthMm * metersPerMm;
	const gapM = rule.gapMm * metersPerMm;
	const leastBendM = LEAST_BEND_MM * metersPerMm;
	for (const sizePt of sizesOf(rule, line.sizeScale)) {
		const emM = sizePt * MM_PER_PT * metersPerMm;
		const scale = emM / face.unitsPerEm;
		for (const trackingEm of trackingsOf(rule)) {
			const setting = setIn(face, line.text, settings, settings, trackingEm);
			const span = Math.ceil((setting.advance * scale * (1 + 2 * END_ROOM)) / stepM);
			let tried = 0;
			for (const candidate of stretchesNearest(along, span, rule, at)) {
				if (tried >= TRIES) break;
				const walk = along[candidate.walk];
				if (!walk) continue;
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
					(box, glyph) => inside(box, extent) && !(beside && lineMeets(own, glyph, box, halfM)),
				);
				if (!laid) continue;
				const middle = Math.floor((candidate.from + candidate.to) / 2);
				return {
					line,
					laid,
					x: walk.xs[middle] ?? 0,
					y: walk.ys[middle] ?? 0,
					sizePt,
					trackingEm,
					item: labelItem(
						`${LABEL_PREFIX}${line.id}`,
						line,
						rule,
						faceId,
						emM,
						haloM,
						laid,
						liftPerM,
					),
				};
			}
		}
	}
	return undefined;
}

/** Whether a box lies within the world's edges. */
function inside(box: Bounds, extent: Bounds): boolean {
	return (
		box.minX >= extent.minX &&
		box.maxX <= extent.maxX &&
		box.minY >= extent.minY &&
		box.maxY <= extent.maxY
	);
}

/** The names of lines put by hand, each laid where it was put, and what each laid name's glyphs cover. */
export interface LinesHeld {
	items: LabelItem[];
	boxes: Map<string, readonly Bounds[]>;
	/** Each line's name as laid, by the id of the entity it is named by. */
	laid: ReadonlyMap<string, HeldAlong>;
}

/**
 * The names of lines put by hand, each laid as near where it was put as its line lets it,
 * whatever else is there: they are set before every other name, which keeps clear of them. A
 * line's name laid as it was at the last derive is the very same.
 */
export function heldAlong(
	lines: readonly NamedLine[],
	style: LabelStyle,
	faces: FaceSet,
	view: LabelView,
	cache: LineLabelCache,
	typeface: Typeface = DEFAULT_TYPEFACE,
): LinesHeld {
	const items: LabelItem[] = [];
	const boxes = new Map<string, readonly Bounds[]>();
	const laid = new Map<string, HeldAlong>();
	const settings = new Map<string, Setting>();
	for (const line of lines) {
		const at = line.heldAt;
		const rule = style.lines[line.classId];
		if (!at || !rule || !line.text) continue;
		const faceId = faceIdOf(typeface, rule.face);
		const face = faces.get(faceId);
		if (!face) continue;
		const made = layHeld(line, at, rule, face, faceId, view, cache, settings);
		if (!made) continue;
		const last = cache.held.get(line.id);
		const held = last?.item.key === made.item.key ? { ...made, item: last.item } : made;
		laid.set(line.id, held);
		items.push(held.item);
		boxes.set(held.item.id, held.laid.boxes);
	}
	cache.held = laid;
	return { items, boxes, laid };
}

/**
 * Where a line's name would be laid if it were put at the point of its line nearest a point of
 * the page, as the last derive drew the line: that ground point, to keep, and the name as laid
 * there. Nothing for a line the last derive did not name.
 */
export function heldAlongAt(
	id: string,
	page: { x: number; y: number },
	style: LabelStyle,
	faces: FaceSet,
	view: LabelView,
	cache: LineLabelCache,
	quantumM: number,
	typeface: Typeface = DEFAULT_TYPEFACE,
): { at: { x: number; y: number }; laid: HeldAlong } | undefined {
	const line = cache.rivers.get(id)?.line ?? cache.roads.get(id)?.line;
	const rule = line && style.lines[line.classId];
	if (!line || !rule) return undefined;
	const faceId = faceIdOf(typeface, rule.face);
	const face = faces.get(faceId);
	if (!face) return undefined;
	const pointed = nearestPoint(line.stretches, page, 0);
	if (!pointed) return undefined;
	// Kept in whole world units, as the document keeps it, and found again from there as a derive finds it.
	const groundY = pointed.y + pointed.heightM * view.liftPerM;
	const at = {
		x: Math.round(pointed.x / quantumM) * quantumM + 0,
		y: Math.round(groundY / quantumM) * quantumM + 0,
	};
	const on = nearestOnLine(line.stretches, at, view.liftPerM);
	const laid = on && layHeld(line, on, rule, face, faceId, view, cache, new Map());
	return laid && { at, laid };
}

/**
 * The middle of the longest stretch in sight of a line the last derive named, on the page:
 * where its name stands best by itself. Nothing for a line it did not name.
 */
export function lineMiddle(
	id: string,
	cache: LineLabelCache,
): { x: number; y: number } | undefined {
	const line = cache.rivers.get(id)?.line ?? cache.roads.get(id)?.line;
	let best: { points: ArrayLike<number>; lengthM: number } | undefined;
	for (const { points } of line?.stretches ?? []) {
		let lengthM = 0;
		for (let k = 0; k + 3 < points.length; k += 2) {
			const dx = (points[k + 2] ?? 0) - (points[k] ?? 0);
			const dy = (points[k + 3] ?? 0) - (points[k + 1] ?? 0);
			lengthM += Math.sqrt(dx * dx + dy * dy);
		}
		if (!best || lengthM > best.lengthM) best = { points, lengthM };
	}
	if (!best) return undefined;
	const { points } = best;
	let left = best.lengthM / 2;
	for (let k = 0; k + 3 < points.length; k += 2) {
		const ax = points[k] ?? 0;
		const ay = points[k + 1] ?? 0;
		const dx = (points[k + 2] ?? 0) - ax;
		const dy = (points[k + 3] ?? 0) - ay;
		const step = Math.sqrt(dx * dx + dy * dy);
		if (step >= left && step > 0) return { x: ax + (dx * left) / step, y: ay + (dy * left) / step };
		left -= step;
	}
	return { x: points[0] ?? 0, y: points[1] ?? 0 };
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

/** What of the page walks cover, joined to a box. */
function joinedWalks(box: Bounds, walks: readonly Walked[]): Bounds {
	const joined = { ...box };
	for (const { xs, ys } of walks) {
		for (let k = 0; k < xs.length; k++) {
			joined.minX = Math.min(joined.minX, xs[k] ?? 0);
			joined.maxX = Math.max(joined.maxX, xs[k] ?? 0);
			joined.minY = Math.min(joined.minY, ys[k] ?? 0);
			joined.maxY = Math.max(joined.maxY, ys[k] ?? 0);
		}
	}
	return joined;
}

/** How far a line's ink reaches to either side of it, at the most. */
function maxHalf(line: NamedLine): number {
	let most = 0;
	for (const { halvesM } of line.stretches) {
		for (let k = 0; k < halvesM.length; k++) most = Math.max(most, halvesM[k] ?? 0);
	}
	return most;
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
	held: ReadonlyMap<string, HeldAlong> = new Map(),
): LabelItem[] {
	const { metersPerMm, liftPerM, extent } = view;
	const cellM = CELL_MM * metersPerMm;
	// The marks and the names taken before are drawn and sorted only once something asks about
	// them: on most derives every line keeps its names, and nothing does.
	let drawn: { x: number; y: number; reach: number }[] | undefined;
	const marksDrawn = () => {
		drawn ??= taken.marks.map((mark) => ({
			x: mark.x,
			y: mark.y - mark.heightM * liftPerM,
			reach: markReachM(mark),
		}));
		return drawn;
	};
	let markNear: NearBoxes | undefined;
	const marksNear = () => {
		if (!markNear) {
			markNear = new NearBoxes(cellM, extent);
			for (const { x, y, reach } of marksDrawn()) {
				markNear.add(x - reach, y - reach, x + reach, y + reach);
			}
		}
		return markNear;
	};
	let takenBoxes: (readonly Bounds[])[] | undefined;
	const boxesTaken = () => {
		takenBoxes ??= taken.labels.map((label) => boxesBefore(label, liftPerM, taken.boxes));
		return takenBoxes;
	};
	let before: { near: NearBoxes; boxes: Bounds[] } | undefined;
	const takenBefore = () => {
		if (!before) {
			before = { near: new NearBoxes(cellM, extent), boxes: boxesTaken().flat() };
			for (const box of before.boxes) before.near.add(box.minX, box.minY, box.maxX, box.maxY);
		}
		return before;
	};
	// What the lines' own names take, in the order they are set.
	const setNear = new NearBoxes(cellM, extent);
	const set: Bounds[] = [];
	const take = (box: Bounds) => {
		setNear.add(box.minX, box.minY, box.maxX, box.maxY);
		set.push(box);
	};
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
		cache.marksGiven = [];
		cache.besidesGiven = [];
		cache.madeIn = madeIn;
		cache.faces = faces;
		cache.crossings = crossings;
	}
	// What changed since the last derive, and where on the page: roads or water that came or
	// went, marks and names beside them that came, went or changed, names along lines gone or
	// now set in another turn, and, as each line is set, names along lines that came out
	// otherwise. A line nothing near which changed keeps the names it had.
	const changed = new Changes(cellM, extent);
	const change = (box: Bounds) => changed.add(box);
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
	// Lists of the very same marks and names as at the last derive have changed nothing.
	if (!sameItems(taken.marks, cache.marksGiven)) {
		const marks = marksDrawn();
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
		differ(cache.marks, marksNow);
		cache.marks = marksNow;
		cache.marksGiven = taken.marks;
	}
	if (!sameItems(taken.labels, cache.besidesGiven)) {
		const boxes = boxesTaken();
		const besidesNow = new Map(
			taken.labels.map(({ id, key }, index) => [id, { key, box: boxRound(boxes[index] ?? []) }]),
		);
		differ(cache.besides, besidesNow);
		cache.besides = besidesNow;
		cache.besidesGiven = taken.labels;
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
		const marks = marksDrawn();
		marksNear().visit(box, (index) => {
			const mark = marks[index];
			if (free && mark && meetsCircle(box, mark.x, mark.y, mark.reach)) free = false;
		});
		if (!free) return false;
		const reach = grown(box, spacingM);
		const bars = (boxes: readonly Bounds[]) => (index: number) => {
			const other = boxes[index];
			if (free && other && meetsBox(box, other, spacingM)) free = false;
		};
		const { near, boxes } = takenBefore();
		near.visit(reach, bars(boxes));
		if (free) setNear.visit(reach, bars(set));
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
		first?: HeldAlong,
	): Laid[] => {
		const span = Math.ceil((setting.advance * scale * (1 + 2 * END_ROOM)) / stepM);
		const own = ownSegments(line, cellM, extent, cache);
		// Scored once for each span, rule and scale a line is set at: nothing else is read.
		const key = `${metersPerMm}\n${span}\n${rule.steepest}\n${rule.sides.join(',')}\n${rule.runOnMm ?? 0}`;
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
		// A name put by hand stands first: its repeats keep their distance from it.
		const placed: { laid: Laid; x: number; y: number }[] = first ? [first] : [];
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
		return placed.slice(first ? 1 : 0).map(({ laid }) => laid);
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
			!changed.meets(last.reads)
		) {
			for (const box of last.boxes) take(box);
			items.push(...last.items);
			placedNow.set(line.id, last);
			continue;
		}
		const haloM = rule.halo.widthMm * metersPerMm;
		const gapM = rule.gapMm * metersPerMm;
		const walks = walksOf(line, stepM, cache);
		const along = runOnWalks(walks, rule);
		const lengthM = walks.reduce((sum, walk) => sum + (walk.xs.length - 1) * stepM, 0);
		const repeatM = rule.repeatMm * metersPerMm;
		const wanted = Math.max(1, Math.floor(lengthM / repeatM));
		const own: LabelItem[] = [];
		const boxes: Bounds[] = [];
		// A name put by hand was set before every other: its repeats take its size and spacing.
		const first = held.get(line.id);
		const firstOf = first?.line === line ? first : undefined;
		const tried = firstOf ? [firstOf.sizePt] : sizesOf(rule, line.sizeScale);
		// At its own size, spaced as its style says, where its line has room; closer step by step
		// where it has not, and then smaller.
		sizes: for (const sizePt of tried) {
			const emM = sizePt * MM_PER_PT * metersPerMm;
			const scale = emM / face.unitsPerEm;
			for (const trackingEm of firstOf ? [firstOf.trackingEm] : trackingsOf(rule)) {
				const setting = setIn(face, line.text, settings, settings, trackingEm);
				const placed = placeAlong(
					line,
					along,
					setting,
					face,
					scale,
					gapM,
					haloM,
					wanted,
					repeatM / 2,
					rule,
					firstOf,
				);
				placed.forEach((laid, at) => {
					const index = at + (firstOf ? 1 : 0);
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
				if (placed.length > 0 || firstOf) break sizes;
			}
		}
		items.push(...own);
		// Its own size reads farthest, and a name running on reads past its line's ends.
		const reach =
			maxHalf(line) +
			gapM +
			2 * haloM +
			READ_EMS *
				rule.sizePt *
				sizeScaleOf({ sizeScale: line.sizeScale }) *
				MM_PER_PT *
				metersPerMm +
			spacingM;
		const reads = grown(joinedWalks(extentOf(line), along), reach);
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
