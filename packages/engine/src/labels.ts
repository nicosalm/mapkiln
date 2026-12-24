// Names set on the map (PLAN D80; DATA_MODEL §6, step 10). So far the names of settlements and
// sites: each beside its mark, in the first of eight places round it that keeps clear of every
// mark and of every name set before it, and where it can of roads and water. Names are set by
// their class's rank, a capital's first, then by id, so every browser sets them alike; a name
// with no place clear is not set. Each is drawn whole, over the terrain, where its mark is.
import type { LabelStyle, PointLabelStyle } from '@map/packs';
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
import { DEFAULT_TYPEFACE, type FaceId, type FaceSet, faceIdOf, type Typeface } from '@map/text';
import type { AreaShape } from './area-room';
import {
	heldOffset,
	heldPlace,
	type LabelOverrides,
	type NameHeld,
	sizeScaleOf,
} from './label-overrides';
import {
	boxesBefore,
	Changes,
	Crossings,
	grown,
	haloWidthM,
	LABEL_PREFIX,
	type LabelView,
	MM_PER_PT,
	meetsBox,
	meetsCircle,
	type NamesBefore,
	NearBoxes,
	NO_NAMES_BEFORE,
	type PlacesRound,
	type Segment,
	type SetBefore,
	type Setting,
	setIn,
} from './label-room';
import type { PointStanding } from './points';
import { sameItems } from './same-items';
import type { Watercourse } from './terrain/watercourses';

export type { LabelView } from './label-room';

/** A place on a diagonal lies as far from the mark as one straight beside it. */
const DIAGONAL = Math.SQRT1_2;
/**
 * The places round a mark a name may stand in, the most wanted first: to its right, above and
 * below right, to its left, above and below left, over it, under it. Each is the way from the
 * mark, x east and y down the page.
 */
const PLACES: readonly (readonly [number, number])[] = [
	[1, 0],
	[DIAGONAL, -DIAGONAL],
	[DIAGONAL, DIAGONAL],
	[-1, 0],
	[-DIAGONAL, -DIAGONAL],
	[-DIAGONAL, DIAGONAL],
	[0, -1],
	[0, 1],
];
/** A road or water across a place costs it one for each length of it this long on paper. */
const CROSSING_UNIT_MM = 0.25;
/**
 * What crosses a place is measured in whole steps, this many to that length, each piece of road
 * or water to the nearest: fine enough to count as the length itself does, and the same in
 * whatever order the pieces are found.
 */
const CROSSING_STEPS_PER_UNIT = 2 ** 20;
/** Marks and names near a place are looked up in square cells this wide on paper. */
const CELL_MM = 4;
/**
 * Roads and water near a place are looked up in finer cells: they lie thick on a big map, and
 * every piece of one in a cell the place touches is measured against it.
 */
const CROSSING_CELL_MM = 1;
const MARK_PREFIX = 'point/';
/** What tells a line's segments from a watercourse's among what names keep off. */
const LINE_SOURCE = 'line\n';
const COURSE_SOURCE = 'course\n';
/** The way a straight label's baseline runs: east. */
const EAST = [1, 0] as const;

/** One of the places a name may stand in: where it would be set, and what of the page it would cover. */
interface Spot {
	startX: number;
	baseline: number;
	box: Bounds;
	/** Past the world's edge: never taken. */
	outside: boolean;
	/** How much road and water cross it, in crossing units: worked out the first time it is asked. */
	crossed?: number;
}

/** A name's places round its mark, with everything they were worked out from. */
interface Spots {
	text: string;
	face: string;
	emM: number;
	clearM: number;
	x: number;
	y: number;
	reach: number;
	gapM: number;
	spots: Spot[];
	/** What of the page any of its places covers. */
	covers: Bounds;
}

/** Results kept between derives: each is what a fresh computation would give. */
export class LabelCache {
	/** The roads and water names keep off, each kept while the line or the course it came from stands. */
	crossings?: Crossings;
	/** The lines and the watercourses they were last gathered from: the very same again give the very same. */
	gathered?: { lines: readonly LineItem[]; courses: readonly Watercourse[] };
	/** The rules and the faces names were last set by: under others, nothing below holds. */
	rules?: string;
	faces?: FaceSet;
	/**
	 * Each name's places round its mark, by its point's id, kept while the name, its mark and how
	 * it is set are the same; what crosses a place is kept until a road or water changes near it.
	 * On a big map most edits change none of that for most names, and what crosses a place is
	 * the costly part.
	 */
	spots = new Map<string, Spots>();
	/** Each text set in each face at the last derive, by face and text. */
	settings = new Map<string, Setting>();
	/**
	 * Each label as last made, by its point's id, with where its text began and its baseline
	 * ran from the point it is drawn about: one the same again is the very same object.
	 */
	items = new Map<string, { item: LabelItem; startX: number; baseline: number }>();
	/** A number for each watercourse seen: a course is the same object for as long as it is unchanged. */
	courses = new WeakMap<Watercourse, number>();
	counted = 0;
	/**
	 * Where each name was set at the last derive, by its point's id: the rank of the place it
	 * took, what that covers and its class's rank, which says when among the names it was set;
	 * or nothing where no place was clear.
	 */
	placed = new Map<string, { rank: number; box: Bounds; turn: number } | null>();
	/** Each mark as it was at the last derive, by its id: what it is, and what of the page it covers. */
	marks = new Map<string, { key: string; box: Bounds }>();
	/**
	 * The marks, and the names set before these, as the last derive was given them. Lists of the
	 * very same things again have changed nothing, and are not gone through.
	 */
	marksGiven: readonly MarkItem[] = [];
	beforeGiven: readonly SetBefore[] = [];
	/** The names beside marks of the last derive: what a name taken in hand is put from. */
	beside?: NamesBeside;
	/** The view the last derive set names in. */
	view?: LabelView;
	/** The ground each area's name was set across at the last derive, by its entity's id. */
	areas = new Map<string, AreaShape>();
	/** Each label of a name put by hand as last made, by its point's id: one the same again is the very same object. */
	held = new Map<string, { item: LabelItem; startX: number; baseline: number }>();
	/** Each name set before these as at the last derive, by its label's id: what it is, and what of the page it covers. */
	before = new Map<string, { key: string; boxes: readonly Bounds[] }>();

	/**
	 * Lets go of everything worked out for each name, as when the rules or the view change: what
	 * the names set before these cover among it, which the view's tilt has a hand in.
	 */
	forget(): void {
		this.spots = new Map();
		this.settings = new Map();
		this.items = new Map();
		this.placed = new Map();
		this.marks = new Map();
		this.before = new Map();
		this.marksGiven = [];
		this.beforeGiven = [];
		this.beside = undefined;
		this.held = new Map();
	}
}

/** The key a line's segments go by among the roads and water names keep off. */
export function lineSource({ id, key }: LineItem): string {
	return `${LINE_SOURCE}${id}\n${key}`;
}

/** The key a watercourse's segments go by among the roads and water names keep off, once they have been gathered. */
export function courseSource(cache: LabelCache, course: Watercourse): string | undefined {
	const number = cache.courses.get(course);
	return number === undefined ? undefined : `${COURSE_SOURCE}${number}`;
}

/** Each line and each watercourse with what gives its segments on the page, by a key that tells it from any other. */
function crossingSources(
	lines: readonly LineItem[],
	courses: readonly Watercourse[],
	liftPerM: number,
	cache: LabelCache,
): Map<string, () => Segment[]> {
	const sources = new Map<string, () => Segment[]>();
	const along = (points: ArrayLike<number>, wet?: ArrayLike<number>): Segment[] => {
		const segments: Segment[] = [];
		for (let k = 0; k + 3 < points.length; k += 2) {
			if (wet && !((wet[k / 2] ?? 0) > 0 && (wet[k / 2 + 1] ?? 0) > 0)) continue;
			segments.push([points[k] ?? 0, points[k + 1] ?? 0, points[k + 2] ?? 0, points[k + 3] ?? 0]);
		}
		return segments;
	};
	for (const line of lines) {
		const { runs } = line;
		sources.set(lineSource(line), () => runs.flatMap((run) => along(runOnPage(run, liftPerM))));
	}
	for (const course of courses) {
		let number = cache.courses.get(course);
		if (number === undefined) {
			number = cache.counted++;
			cache.courses.set(course, number);
		}
		sources.set(`${COURSE_SOURCE}${number}`, () => {
			const { course: points, halves, levels } = course;
			const drawn = new Float64Array(points.length);
			for (let k = 0; k + 1 < points.length; k += 2) {
				drawn[k] = points[k] ?? 0;
				drawn[k + 1] = (points[k + 1] ?? 0) - (levels[k / 2] ?? 0) * liftPerM;
			}
			return along(drawn, halves);
		});
	}
	return sources;
}

/** A name to set beside its mark this derive, with its places round the mark. */
export interface NameBeside extends PlacesRound {
	point: PointStanding;
	rule: PointLabelStyle;
	text: string;
	faceId: FaceId;
	setting: Setting;
	emM: number;
	scale: number;
	/** The room it keeps round its letters, and how far out its halo is drawn. */
	clearM: number;
	haloM: number;
	/** Where its mark is among the marks, and where it is drawn. */
	own: number;
	mark: { x: number; y: number; reach: number };
	spots: Spots;
	/** Its places are the very ones of the last derive. */
	same: boolean;
	/** Where it was put by hand: it stands there, set before every other name. */
	held?: NameHeld;
}

/**
 * The names to set beside marks this derive, by rank and then by id, each with its places round
 * its mark, and the marks as drawn: what names set before them leave them a place of.
 */
export interface NamesBeside {
	named: NameBeside[];
	/** The class's rank of every name a point has, which says when among the names it is set. */
	turns: ReadonlyMap<string, number>;
	marks: readonly MarkItem[];
	drawn: readonly { x: number; y: number; reach: number }[];
	markNear: NearBoxes;
	/** Each text set in each face this derive. */
	settings: Map<string, Setting>;
}

/**
 * The roads and water names keep off where they can, brought up to what is drawn now: each line
 * and watercourse gives its segments once, and what came or went since they were last gathered
 * is the index's `lastChanged`. Gathered once a derive, before any name is set, so every name
 * reads the very same roads and water and sees the very same changes.
 */
export function gatherCrossings(
	over: { lines: readonly LineItem[]; courses: readonly Watercourse[] },
	{ metersPerMm, liftPerM, extent }: LabelView,
	cache: LabelCache,
): Crossings {
	const cellM = CROSSING_CELL_MM * metersPerMm;
	if (!cache.crossings?.fits(cellM, extent, liftPerM)) {
		cache.crossings = new Crossings(cellM, extent, liftPerM);
		cache.gathered = undefined;
		cache.forget();
	}
	const last = cache.gathered;
	if (last && sameItems(last.lines, over.lines) && sameItems(last.courses, over.courses)) {
		cache.crossings.rest();
	} else {
		cache.crossings.update(crossingSources(over.lines, over.courses, liftPerM, cache));
	}
	cache.gathered = over;
	return cache.crossings;
}

/**
 * The names of settlements and sites to set, each with its places round its mark, kept from the
 * last derive while the name, its mark and how it is set are the same. A point with no name, no
 * mark or no label in the style has none.
 */
export function namesBeside(
	points: readonly PointStanding[],
	names: Readonly<Record<string, string>>,
	marks: readonly MarkItem[],
	style: LabelStyle,
	faces: FaceSet,
	view: LabelView,
	cache: LabelCache,
	typeface: Typeface = DEFAULT_TYPEFACE,
	overrides: LabelOverrides = {},
): NamesBeside {
	const { metersPerMm, liftPerM, extent } = view;
	const toName: { point: PointStanding; rule: PointLabelStyle; text: string }[] = [];
	for (const point of points) {
		const rule = style.points[point.classId];
		const text = names[point.id];
		if (rule && text) toName.push({ point, rule, text });
	}
	toName.sort((a, b) => a.rule.rank - b.rule.rank || (a.point.id < b.point.id ? -1 : 1));
	const cellM = CELL_MM * metersPerMm;
	const markNear = new NearBoxes(cellM, extent);
	const markIndex = new Map<string, number>();
	const drawn = marks.map((mark, index) => {
		const reach = markReachM(mark);
		const x = mark.x;
		const y = mark.y - mark.heightM * liftPerM;
		markNear.add(x - reach, y - reach, x + reach, y + reach);
		markIndex.set(mark.id, index);
		return { x, y, reach };
	});
	// The typeface is part of the rules: each class's face is the style of it the class asks for.
	const rules = `${typeface}\n${JSON.stringify(style)}`;
	if (cache.rules !== rules || cache.faces !== faces) {
		cache.forget();
		cache.rules = rules;
		cache.faces = faces;
	}
	const gapM = style.gapMm * metersPerMm;
	const settings = new Map<string, Setting>();
	const named: NameBeside[] = [];
	for (const { point, rule, text } of toName) {
		const faceId = faceIdOf(typeface, rule.face);
		const face = faces.get(faceId);
		const markId = `${MARK_PREFIX}${point.id}`;
		const own = markIndex.get(markId);
		const mark = own === undefined ? undefined : drawn[own];
		if (!face || !mark || own === undefined) continue;
		const override = overrides[point.id];
		const emM = rule.sizePt * sizeScaleOf(override) * MM_PER_PT * metersPerMm;
		const scale = emM / face.unitsPerEm;
		const clearM = rule.clearMm * metersPerMm;
		const setting = setIn(face, text, cache.settings, settings);
		const kept = cache.spots.get(point.id);
		const same =
			kept !== undefined &&
			kept.text === text &&
			kept.face === faceId &&
			kept.emM === emM &&
			kept.clearM === clearM &&
			kept.x === mark.x &&
			kept.y === mark.y &&
			kept.reach === mark.reach &&
			kept.gapM === gapM;
		const spots: Spots =
			kept && same
				? kept
				: {
						text,
						face: faceId,
						emM,
						clearM,
						x: mark.x,
						y: mark.y,
						reach: mark.reach,
						gapM,
						...placesRound(
							setting,
							scale,
							face.capHeight * scale,
							clearM,
							mark,
							mark.reach + gapM,
							extent,
						),
					};
		named.push({
			id: point.id,
			markId,
			places: spots.spots,
			covers: spots.covers,
			point,
			rule,
			text,
			faceId,
			setting,
			emM,
			scale,
			clearM,
			haloM: haloWidthM(style.halo, emM, metersPerMm),
			own,
			mark,
			spots,
			same,
			...(override?.held ? { held: override.held } : {}),
		});
	}
	// Only the names set by their places take turns: one put by hand is set before them all.
	const turns = new Map(
		named.filter((name) => !isHeld(name)).map(({ id, rule }) => [id, rule.rank]),
	);
	const beside = { named, turns, marks, drawn, markNear, settings };
	cache.beside = beside;
	cache.view = view;
	return beside;
}

/** Whether a name beside its mark was put there by hand, in a place there is or off its places. */
function isHeld({ held }: Pick<NameBeside, 'held'>): boolean {
	return heldPlace(held) !== undefined || heldOffset(held) !== undefined;
}

/** The names beside marks that find their own places: those put by hand are set before them. */
export function placedByThemselves(names: readonly NameBeside[]): NameBeside[] {
	return names.filter((name) => !isHeld(name));
}

/**
 * Where a name put by hand round its mark stands: in its place there, or with the middle of
 * what it covers as far from its mark on paper as it was put. Nothing for one not put by hand.
 */
export function heldSpot(
	name: Pick<NameBeside, 'held' | 'spots' | 'setting' | 'scale' | 'clearM' | 'mark'>,
	metersPerMm: number,
): Pick<Spot, 'startX' | 'baseline' | 'box'> | undefined {
	const place = heldPlace(name.held);
	if (place !== undefined) return name.spots.spots[place];
	const offset = heldOffset(name.held);
	if (!offset) return undefined;
	const { setting, scale, clearM, mark } = name;
	const { ink } = setting;
	const startX = mark.x + offset.x * metersPerMm - ((ink.minX + ink.maxX) / 2) * scale;
	const baseline = mark.y + offset.y * metersPerMm + ((ink.minY + ink.maxY) / 2) * scale;
	return {
		startX,
		baseline,
		box: {
			minX: startX + ink.minX * scale - clearM,
			minY: baseline - ink.maxY * scale - clearM,
			maxX: startX + ink.maxX * scale + clearM,
			maxY: baseline - ink.minY * scale + clearM,
		},
	};
}

/**
 * The label of a name beside its mark, standing in a spot: kept as the very same object from
 * `kept` where it is the same again. What it was made as goes into `made`.
 */
function labelAt(
	name: NameBeside,
	spot: Pick<Spot, 'startX' | 'baseline' | 'box'>,
	marks: readonly MarkItem[],
	kept: ReadonlyMap<string, { item: LabelItem; startX: number; baseline: number }>,
	made: Map<string, { item: LabelItem; startX: number; baseline: number }>,
): LabelItem {
	const { point, rule, text, faceId, emM, clearM, haloM, own, mark, setting, scale } = name;
	/** How far its halo reaches past the room it keeps. */
	const pastM = Math.max(0, haloM - clearM);
	// Where the text begins and its baseline runs, from the point the label is drawn about.
	const startX = spot.startX - mark.x;
	const baseline = spot.baseline - mark.y;
	const heightM = marks[own]?.heightM ?? 0;
	const last = kept.get(point.id);
	const item =
		last &&
		last.startX === startX &&
		last.baseline === baseline &&
		sameLabel(last.item, point, text, rule, faceId, emM, haloM, heightM)
			? last.item
			: labelItem(
					point,
					text,
					rule,
					faceId,
					emM,
					haloM,
					heightM,
					setting,
					scale,
					startX,
					baseline,
					{
						minX: spot.box.minX - mark.x - pastM,
						minY: spot.box.minY - mark.y - pastM,
						maxX: spot.box.maxX - mark.x + pastM,
						maxY: spot.box.maxY - mark.y + pastM,
					},
				);
	made.set(point.id, { item, startX, baseline });
	return item;
}

/**
 * A settlement's or a site's name as it would be set if it were put by hand: in a place round
 * its mark, or off its places. Nothing where it was not set beside its mark by the last derive.
 */
export function labelHeld(
	beside: NamesBeside,
	id: string,
	held: NameHeld,
	metersPerMm: number,
): LabelItem | undefined {
	const name = beside.named.find((each) => each.id === id);
	const spot = name && heldSpot({ ...name, held }, metersPerMm);
	return name && spot && labelAt(name, spot, beside.marks, new Map(), new Map());
}

/**
 * The names of settlements and sites put by hand round their marks, each where it was put,
 * whatever else is there: they are set before every other name, which keeps clear of them.
 */
export function heldBeside(beside: NamesBeside, view: LabelView, cache: LabelCache): LabelItem[] {
	const made: LabelCache['held'] = new Map();
	const items: LabelItem[] = [];
	for (const name of beside.named) {
		const spot = heldSpot(name, view.metersPerMm);
		if (spot) items.push(labelAt(name, spot, beside.marks, cache.held, made));
	}
	cache.held = made;
	return items;
}

/**
 * The names of settlements and sites, each set beside its mark where the scene draws it, off
 * the roads and water `crossings` gathered for this derive where they can.
 */
export function pointLabels(
	points: readonly PointStanding[],
	names: Readonly<Record<string, string>>,
	marks: readonly MarkItem[],
	crossings: Crossings,
	style: LabelStyle,
	faces: FaceSet,
	view: LabelView,
	cache: LabelCache,
	typeface: Typeface = DEFAULT_TYPEFACE,
	earlier: NamesBefore = NO_NAMES_BEFORE,
): LabelItem[] {
	return setBeside(
		namesBeside(points, names, marks, style, faces, view, cache, typeface),
		crossings,
		style,
		view,
		cache,
		earlier,
	);
}

/**
 * The names `namesBeside` gives, each set beside its mark in the first of its places that keeps
 * clear of every mark and every name set before it, off the roads and water `crossings` gathered
 * for this derive where it can.
 */
export function setBeside(
	beside: NamesBeside,
	crossings: Crossings,
	style: LabelStyle,
	view: LabelView,
	cache: LabelCache,
	earlier: NamesBefore = NO_NAMES_BEFORE,
): LabelItem[] {
	const { metersPerMm, liftPerM, extent } = view;
	const { named, turns, marks, drawn: drawnMarks, markNear } = beside;
	const cellM = CELL_MM * metersPerMm;
	// What changed since the last derive, and where on the page: roads or water that came or
	// went (what crosses a place near there is measured again), marks that came, went or
	// moved, and names that took another place. A name with no change near any of its places
	// takes the very place it took then: names are set in the same order, and everything it
	// was set against near it is as it was.
	const wet = new Changes(cellM, extent);
	const changed = new Changes(cellM, extent);
	const change = (box: Bounds) => changed.add(box);
	for (const box of crossings.lastChanged) {
		wet.add(box);
		change(box);
	}
	let marksNow = cache.marks;
	if (!sameItems(marks, cache.marksGiven)) {
		marksNow = new Map();
		marks.forEach(({ id, key }, index) => {
			const drawn = drawnMarks[index];
			if (!drawn) return;
			const box = {
				minX: drawn.x - drawn.reach,
				minY: drawn.y - drawn.reach,
				maxX: drawn.x + drawn.reach,
				maxY: drawn.y + drawn.reach,
			};
			marksNow.set(id, { key, box });
			const last = cache.marks.get(id);
			if (last?.key === key) return;
			change(box);
			if (last) change(last.box);
		});
		for (const [id, { box }] of cache.marks) if (!marksNow.has(id)) change(box);
	}
	// Names set before these, as a realm's across its land, bar the places they lie over.
	let beforeNow = cache.before;
	if (!sameItems(earlier.labels, cache.beforeGiven)) {
		beforeNow = new Map();
		for (const label of earlier.labels) {
			const last = cache.before.get(label.id);
			const kept = last?.key === label.key ? last : undefined;
			const now = kept ?? { key: label.key, boxes: boxesBefore(label, liftPerM, earlier.boxes) };
			beforeNow.set(label.id, now);
			if (kept) continue;
			for (const box of now.boxes) change(box);
			for (const box of last?.boxes ?? []) change(box);
		}
		for (const [id, { boxes }] of cache.before) {
			if (!beforeNow.has(id)) for (const box of boxes) change(box);
		}
	}
	// A name gone, or now set in another turn, no longer bars the names set after it where it
	// stood: those it was set before may now be set after it, and the other way round.
	for (const [id, last] of cache.placed) if (last && turns.get(id) !== last.turn) change(last.box);
	const placedNow: LabelCache['placed'] = new Map();
	const crossingStepM = (CROSSING_UNIT_MM * metersPerMm) / CROSSING_STEPS_PER_UNIT;
	const crossedIn = (box: Bounds): number =>
		Math.floor(crossings.stepsIn(box, crossingStepM) / CROSSING_STEPS_PER_UNIT);
	const spacingM = style.spacingMm * metersPerMm;
	const setNear = new NearBoxes(cellM, extent);
	const set: Bounds[] = [];
	const take = (box: Bounds) => {
		setNear.add(box.minX, box.minY, box.maxX, box.maxY);
		set.push(box);
	};
	for (const { boxes } of beforeNow.values()) for (const box of boxes) take(box);
	const items: LabelItem[] = [];
	const made: LabelCache['items'] = new Map();
	const spotsMade = new Map<string, Spots>();
	for (const name of named) {
		const { point, rule, own, spots: kept, same } = name;
		if (same && wet.meets(kept.covers)) {
			for (const spot of kept.spots) spot.crossed = undefined;
		}
		spotsMade.set(point.id, kept);
		// A name put by hand was set before every other: it takes no place here.
		if (isHeld(name)) continue;
		const clearAt = (box: Bounds): boolean => {
			let clear = true;
			markNear.visit(box, (index) => {
				const other = drawnMarks[index];
				if (clear && index !== own && other && meetsCircle(box, other.x, other.y, other.reach))
					clear = false;
			});
			if (!clear) return false;
			setNear.visit(grown(box, spacingM), (index) => {
				const other = set[index];
				if (clear && other && meetsBox(box, other, spacingM)) clear = false;
			});
			return clear;
		};
		const before = cache.placed.get(point.id);
		let taken: number | undefined;
		// A name set within spacing of a place bars it, so a change that near is a change to it.
		if (same && before !== undefined && !changed.meets(grown(kept.covers, spacingM))) {
			taken = before?.rank;
		} else {
			let best: { cost: number; rank: number } | undefined;
			for (let rank = 0; rank < kept.spots.length; rank++) {
				const spot = kept.spots[rank];
				// No place after this one can cost less than its rank.
				if (!spot || (best && best.cost <= rank)) break;
				if (spot.outside || !clearAt(spot.box)) continue;
				spot.crossed ??= crossedIn(spot.box);
				const cost = rank + spot.crossed;
				if (!best || cost < best.cost) best = { cost, rank };
			}
			taken = best?.rank;
			if (!same || before?.rank !== taken) {
				if (before) change(before.box);
				const now = taken === undefined ? undefined : kept.spots[taken];
				if (now) change(now.box);
			}
		}
		const spot = taken === undefined ? undefined : kept.spots[taken];
		placedNow.set(
			point.id,
			spot && taken !== undefined ? { rank: taken, box: spot.box, turn: rule.rank } : null,
		);
		if (!spot) continue;
		take(spot.box);
		items.push(labelAt(name, spot, marks, cache.items, made));
	}
	cache.items = made;
	cache.settings = beside.settings;
	cache.spots = spotsMade;
	cache.placed = placedNow;
	cache.marks = marksNow;
	cache.before = beforeNow;
	cache.marksGiven = marks;
	cache.beforeGiven = earlier.labels;
	return items;
}

/**
 * The places round a mark a name may stand in, in the order they are wanted, and what of the
 * page any of them covers.
 */
function placesRound(
	setting: Setting,
	scale: number,
	capM: number,
	clearM: number,
	mark: { x: number; y: number },
	out: number,
	extent: Bounds,
): { spots: Spot[]; covers: Bounds } {
	const width = setting.advance * scale;
	const spots = PLACES.map(([dx, dy]) => {
		const startX =
			dx > 0 ? mark.x + dx * out : dx < 0 ? mark.x + dx * out - width : mark.x - width / 2;
		const baseline =
			dy === 0 ? mark.y + capM / 2 : dy < 0 ? mark.y + dy * out : mark.y + dy * out + capM;
		const box = {
			minX: startX + setting.ink.minX * scale - clearM,
			minY: baseline - setting.ink.maxY * scale - clearM,
			maxX: startX + setting.ink.maxX * scale + clearM,
			maxY: baseline - setting.ink.minY * scale + clearM,
		};
		const outside =
			box.minX < extent.minX ||
			box.maxX > extent.maxX ||
			box.minY < extent.minY ||
			box.maxY > extent.maxY;
		return { startX, baseline, box, outside };
	});
	const covers = { ...(spots[0]?.box ?? { minX: 0, minY: 0, maxX: 0, maxY: 0 }) };
	for (const { box } of spots) {
		covers.minX = Math.min(covers.minX, box.minX);
		covers.minY = Math.min(covers.minY, box.minY);
		covers.maxX = Math.max(covers.maxX, box.maxX);
		covers.maxY = Math.max(covers.maxY, box.maxY);
	}
	return { spots, covers };
}

/** Whether a label as last made says the very same of a point now. */
function sameLabel(
	label: LabelItem,
	point: PointStanding,
	text: string,
	rule: PointLabelStyle,
	faceId: FaceId,
	emM: number,
	haloM: number,
	heightM: number,
): boolean {
	return (
		label.text === text &&
		label.face === faceId &&
		label.emM === emM &&
		label.color === rule.color &&
		label.halo?.color === rule.halo &&
		label.halo.widthM === haloM &&
		label.x === point.x &&
		label.y === point.y &&
		label.heightM === heightM
	);
}

/**
 * A point's label: its text set from `startX` along a baseline `baseline` below the point it is
 * drawn about. What it draws is all in what its key is made of: the glyphs follow from the text,
 * the face, the size and where the text begins.
 */
function labelItem(
	point: PointStanding,
	text: string,
	rule: PointLabelStyle,
	faceId: FaceId,
	emM: number,
	haloM: number,
	heightM: number,
	setting: Setting,
	scale: number,
	startX: number,
	baseline: number,
	bounds: Bounds,
): LabelItem {
	const halo = { color: rule.halo, widthM: haloM };
	const key = new Fingerprint()
		.addString(text)
		.addString(faceId)
		.addNumber(emM)
		.addString(rule.color)
		.addString(halo.color)
		.addNumber(halo.widthM)
		.addNumber(point.x)
		.addNumber(point.y)
		.addNumber(heightM)
		.addNumber(startX)
		.addNumber(baseline)
		.digest();
	const glyphs = new Float64Array(setting.glyphs.length * GLYPH_STRIDE);
	setting.glyphs.forEach((glyph, index) => {
		const at = index * GLYPH_STRIDE;
		glyphs[at] = glyph;
		glyphs[at + 1] = startX + (setting.offsets[index] ?? 0) * scale;
		glyphs[at + 2] = baseline;
		glyphs[at + 3] = EAST[0];
		glyphs[at + 4] = EAST[1];
	});
	return {
		id: `${LABEL_PREFIX}${point.id}`,
		provenance: [point.id],
		key,
		text,
		x: point.x,
		y: point.y,
		heightM,
		face: faceId,
		emM,
		color: rule.color,
		halo,
		glyphs,
		bounds,
	};
}
