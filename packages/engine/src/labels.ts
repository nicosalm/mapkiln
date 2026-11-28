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
import { type Face, type FaceSet, shape } from '@map/text';
import type { PointStanding } from './points';
import type { Watercourse } from './terrain/watercourses';

const MM_PER_PT = 25.4 / 72;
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
/** Marks and names near a place are looked up in square cells this wide on paper. */
const CELL_MM = 4;
/**
 * Roads and water near a place are looked up in finer cells: they lie thick on a big map, and
 * every piece of one in a cell the place touches is measured against it.
 */
const CROSSING_CELL_MM = 1;
const LABEL_PREFIX = 'label/';
const MARK_PREFIX = 'point/';
/** What tells a line's segments from a watercourse's among what names keep off. */
const LINE_SOURCE = 'line\n';
const COURSE_SOURCE = 'course\n';
/** The way a straight label's baseline runs: east. */
const EAST = [1, 0] as const;

export interface LabelView {
	metersPerMm: number;
	/** How far each meter of height lifts the ground up the page. */
	liftPerM: number;
	/** The world's bounds: no name is set past them. */
	extent: Bounds;
}

/** A text set in a face, with how far its ink reaches, in font units with y up. */
interface Setting {
	glyphs: readonly number[];
	offsets: readonly number[];
	advance: number;
	ink: Bounds;
}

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
	haloM: number;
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

	/** Lets go of everything worked out for each name, as when the rules or the view change. */
	forget(): void {
		this.spots = new Map();
		this.settings = new Map();
		this.items = new Map();
		this.placed = new Map();
		this.marks = new Map();
	}
}

/** Things sorted into square cells by the part of the page they cover, to find those near a box. */
class Near {
	private readonly cells = new Map<number, number[]>();
	private readonly columns: number;
	/** The visit at which each thing was last seen: dense, so a look-up is a read of memory. */
	private seen = new Float64Array(0);
	private stamp = 0;

	constructor(
		private readonly cellM: number,
		private readonly extent: Bounds,
	) {
		this.columns = Math.ceil((extent.maxX - extent.minX) / cellM) + 1;
	}

	private span(minX: number, minY: number, maxX: number, maxY: number) {
		const { minX: x0, minY: y0 } = this.extent;
		return {
			fromI: Math.floor((minX - x0) / this.cellM),
			toI: Math.floor((maxX - x0) / this.cellM),
			fromJ: Math.floor((minY - y0) / this.cellM),
			toJ: Math.floor((maxY - y0) / this.cellM),
		};
	}

	add(index: number, minX: number, minY: number, maxX: number, maxY: number): void {
		if (index >= this.seen.length) {
			const seen = new Float64Array(Math.max(index + 1, this.seen.length * 2));
			seen.set(this.seen);
			this.seen = seen;
		}
		const { fromI, toI, fromJ, toJ } = this.span(minX, minY, maxX, maxY);
		for (let j = fromJ; j <= toJ; j++) {
			for (let i = fromI; i <= toI; i++) {
				const key = j * this.columns + i;
				const list = this.cells.get(key);
				if (list) list.push(index);
				else this.cells.set(key, [index]);
			}
		}
	}

	/** Visits each thing whose cells meet the box once. */
	visit(box: Bounds, each: (index: number) => void): void {
		this.stamp += 1;
		const { fromI, toI, fromJ, toJ } = this.span(box.minX, box.minY, box.maxX, box.maxY);
		for (let j = fromJ; j <= toJ; j++) {
			for (let i = fromI; i <= toI; i++) {
				for (const index of this.cells.get(j * this.columns + i) ?? []) {
					if (this.seen[index] === this.stamp) continue;
					this.seen[index] = this.stamp;
					each(index);
				}
			}
		}
	}
}

/** How much of a segment lies inside a box. */
function lengthInside(ax: number, ay: number, bx: number, by: number, box: Bounds): number {
	const dx = bx - ax;
	const dy = by - ay;
	let from = 0;
	let to = 1;
	const edges = [
		[-dx, ax - box.minX],
		[dx, box.maxX - ax],
		[-dy, ay - box.minY],
		[dy, box.maxY - ay],
	] as const;
	for (const [p, q] of edges) {
		if (p === 0) {
			if (q < 0) return 0;
			continue;
		}
		const t = q / p;
		if (p < 0) from = Math.max(from, t);
		else to = Math.min(to, t);
		if (from > to) return 0;
	}
	return (to - from) * Math.sqrt(dx * dx + dy * dy);
}

function meetsCircle(box: Bounds, x: number, y: number, r: number): boolean {
	const dx = Math.max(box.minX - x, 0, x - box.maxX);
	const dy = Math.max(box.minY - y, 0, y - box.maxY);
	return dx * dx + dy * dy < r * r;
}

function grown({ minX, minY, maxX, maxY }: Bounds, by: number): Bounds {
	return { minX: minX - by, minY: minY - by, maxX: maxX + by, maxY: maxY + by };
}

function meetsBox(a: Bounds, b: Bounds, apart: number): boolean {
	return (
		a.minX - apart < b.maxX &&
		b.minX - apart < a.maxX &&
		a.minY - apart < b.maxY &&
		b.minY - apart < a.maxY
	);
}

/** A text set in a face: as kept, or set afresh. Either way it is kept for the next derive. */
function setIn(
	face: Face,
	text: string,
	kept: ReadonlyMap<string, Setting>,
	now: Map<string, Setting>,
): Setting {
	const key = `${face.id}\n${text}`;
	let setting = now.get(key) ?? kept.get(key);
	if (!setting) {
		const { glyphs, offsets, advance } = shape(face, text);
		const ink = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
		let inked = false;
		glyphs.forEach((glyph, index) => {
			const box = face.box(glyph);
			if (box.maxX <= box.minX) return;
			const offset = offsets[index] ?? 0;
			ink.minX = inked ? Math.min(ink.minX, offset + box.minX) : offset + box.minX;
			ink.maxX = inked ? Math.max(ink.maxX, offset + box.maxX) : offset + box.maxX;
			ink.minY = inked ? Math.min(ink.minY, box.minY) : box.minY;
			ink.maxY = inked ? Math.max(ink.maxY, box.maxY) : box.maxY;
			inked = true;
		});
		setting = { glyphs, offsets, advance, ink };
	}
	now.set(key, setting);
	return setting;
}

/** A segment of road or water on the page: ax, ay, bx, by. */
type Segment = readonly [number, number, number, number];

/**
 * The roads and the water a name keeps off where it can, as segments on the page, sorted into
 * fine cells. Each line and each watercourse gives its segments once, and they are kept for
 * as long as it stands: a change brings in only the segments of what is new and lets go of
 * those of what is gone, and says where on the page that was.
 */
class Crossings {
	private cells: Near;
	/** Each segment by its number; one let go of is no longer here, though cells may name it. */
	private segments = new Map<number, Segment>();
	/** The numbers of the segments each line or watercourse gave, and what of the page they cover. */
	private readonly sources = new Map<string, { ids: number[]; box: Bounds }>();
	private next = 0;
	/** How many numbers the cells still hold of segments let go of. */
	private gone = 0;

	constructor(
		private readonly cellM: number,
		private readonly extent: Bounds,
		readonly liftPerM: number,
	) {
		this.cells = new Near(cellM, extent);
	}

	/** How many segments there are. */
	get held(): number {
		return this.segments.size;
	}

	/** How many numbers have been given out since the cells were last sorted. */
	get numbered(): number {
		return this.next;
	}

	/** Whether this was gathered for a view such as this one. */
	fits(cellM: number, extent: Bounds, liftPerM: number): boolean {
		return (
			cellM === this.cellM &&
			liftPerM === this.liftPerM &&
			extent.minX === this.extent.minX &&
			extent.minY === this.extent.minY &&
			extent.maxX === this.extent.maxX &&
			extent.maxY === this.extent.maxY
		);
	}

	/**
	 * Brings the segments up to these sources, each a key and what gives its segments: gives
	 * what of the page the sources that came or went cover.
	 */
	update(wanted: ReadonlyMap<string, () => Segment[]>): Bounds[] {
		const changed: Bounds[] = [];
		for (const [key, { ids, box }] of this.sources) {
			if (wanted.has(key)) continue;
			for (const id of ids) this.segments.delete(id);
			this.gone += ids.length;
			this.sources.delete(key);
			changed.push(box);
		}
		for (const [key, give] of wanted) {
			if (this.sources.has(key)) continue;
			const ids: number[] = [];
			const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
			for (const segment of give()) {
				const id = this.file(segment);
				ids.push(id);
				const [ax, ay, bx, by] = segment;
				box.minX = Math.min(box.minX, ax, bx);
				box.minY = Math.min(box.minY, ay, by);
				box.maxX = Math.max(box.maxX, ax, bx);
				box.maxY = Math.max(box.maxY, ay, by);
			}
			this.sources.set(key, { ids, box });
			if (ids.length > 0) changed.push(box);
		}
		// The cells keep the numbers of segments let go of; past as many as they hold of the rest,
		// the segments there are are numbered and sorted again, so neither grows with every edit.
		if (this.gone > this.segments.size) {
			const segments = this.segments;
			this.cells = new Near(this.cellM, this.extent);
			this.segments = new Map();
			this.next = 0;
			for (const source of this.sources.values()) {
				source.ids = source.ids.flatMap((id) => {
					const segment = segments.get(id);
					return segment ? [this.file(segment)] : [];
				});
			}
			this.gone = 0;
		}
		return changed;
	}

	/** Numbers a segment and sorts it into the cells it crosses. */
	private file(segment: Segment): number {
		const id = this.next++;
		const [ax, ay, bx, by] = segment;
		this.segments.set(id, segment);
		this.cells.add(id, Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by));
		return id;
	}

	/** How much road and water lies inside a box, in meters. */
	lengthIn(box: Bounds): number {
		let length = 0;
		this.cells.visit(box, (id) => {
			const segment = this.segments.get(id);
			if (segment) length += lengthInside(segment[0], segment[1], segment[2], segment[3], box);
		});
		return length;
	}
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
	for (const { id, key, runs } of lines) {
		sources.set(`${LINE_SOURCE}${id}\n${key}`, () =>
			runs.flatMap((run) => along(runOnPage(run, liftPerM))),
		);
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

interface Named {
	point: PointStanding;
	rule: PointLabelStyle;
	text: string;
}

/**
 * The names of settlements and sites, each set beside its mark where the scene draws it. A
 * point with no name, no mark or no label in the style has none.
 */
export function pointLabels(
	points: readonly PointStanding[],
	names: Readonly<Record<string, string>>,
	marks: readonly MarkItem[],
	over: { lines: readonly LineItem[]; courses: readonly Watercourse[] },
	style: LabelStyle,
	faces: FaceSet,
	view: LabelView,
	cache: LabelCache,
): LabelItem[] {
	const { metersPerMm, liftPerM, extent } = view;
	const named: Named[] = [];
	for (const point of points) {
		const rule = style.points[point.classId];
		const text = names[point.id];
		if (rule && text) named.push({ point, rule, text });
	}
	named.sort((a, b) => a.rule.rank - b.rule.rank || (a.point.id < b.point.id ? -1 : 1));
	const cellM = CELL_MM * metersPerMm;
	const markNear = new Near(cellM, extent);
	const markIndex = new Map<string, number>();
	const drawnMarks = marks.map((mark, index) => {
		const reach = markReachM(mark);
		const x = mark.x;
		const y = mark.y - mark.heightM * liftPerM;
		markNear.add(index, x - reach, y - reach, x + reach, y + reach);
		markIndex.set(mark.id, index);
		return { x, y, reach };
	});
	const crossingCellM = CROSSING_CELL_MM * metersPerMm;
	const rules = JSON.stringify(style);
	if (!cache.crossings?.fits(crossingCellM, extent, liftPerM)) {
		cache.crossings = new Crossings(crossingCellM, extent, liftPerM);
		cache.forget();
	}
	if (cache.rules !== rules || cache.faces !== faces) {
		cache.forget();
		cache.rules = rules;
		cache.faces = faces;
	}
	const crossings = cache.crossings;
	// What changed since the last derive, and where on the page: roads or water that came or
	// went (what crosses a place near there is measured again), marks that came, went or
	// moved, and names that took another place. A name with no change near any of its places
	// takes the very place it took then: names are set in the same order, and everything it
	// was set against near it is as it was.
	const wet = new Near(cellM, extent);
	const changed = new Near(cellM, extent);
	let changes = 0;
	const change = ({ minX, minY, maxX, maxY }: Bounds) => {
		changed.add(changes++, minX, minY, maxX, maxY);
	};
	crossings
		.update(crossingSources(over.lines, over.courses, liftPerM, cache))
		.forEach((box, index) => {
			wet.add(index, box.minX, box.minY, box.maxX, box.maxY);
			change(box);
		});
	const marksNow: LabelCache['marks'] = new Map();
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
	// A name gone, or now set in another turn, no longer bars the names set after it where it
	// stood: those it was set before may now be set after it, and the other way round.
	const turns = new Map(named.map(({ point, rule }) => [point.id, rule.rank]));
	for (const [id, last] of cache.placed) if (last && turns.get(id) !== last.turn) change(last.box);
	const meets = (near: Near, box: Bounds): boolean => {
		let met = false;
		near.visit(box, () => {
			met = true;
		});
		return met;
	};
	const placedNow: LabelCache['placed'] = new Map();
	const crossingUnitM = CROSSING_UNIT_MM * metersPerMm;
	const crossedIn = (box: Bounds): number => Math.floor(crossings.lengthIn(box) / crossingUnitM);
	const gapM = style.gapMm * metersPerMm;
	const spacingM = style.spacingMm * metersPerMm;
	const settingsMade = new Map<string, Setting>();
	const setNear = new Near(cellM, extent);
	const set: Bounds[] = [];
	const items: LabelItem[] = [];
	const made: LabelCache['items'] = new Map();
	const spotsMade = new Map<string, Spots>();
	for (const { point, rule, text } of named) {
		const face = faces.get(rule.face);
		const own = markIndex.get(`${MARK_PREFIX}${point.id}`);
		const mark = own === undefined ? undefined : drawnMarks[own];
		if (!face || !mark || own === undefined) continue;
		const emM = rule.sizePt * MM_PER_PT * metersPerMm;
		const scale = emM / face.unitsPerEm;
		const haloM = rule.halo.widthMm * metersPerMm;
		const setting = setIn(face, text, cache.settings, settingsMade);
		let kept = cache.spots.get(point.id);
		const same =
			kept !== undefined &&
			kept.text === text &&
			kept.face === rule.face &&
			kept.emM === emM &&
			kept.haloM === haloM &&
			kept.x === mark.x &&
			kept.y === mark.y &&
			kept.reach === mark.reach &&
			kept.gapM === gapM;
		if (!kept || !same) {
			kept = {
				text,
				face: rule.face,
				emM,
				haloM,
				x: mark.x,
				y: mark.y,
				reach: mark.reach,
				gapM,
				...placesRound(
					setting,
					scale,
					face.capHeight * scale,
					haloM,
					mark,
					mark.reach + gapM,
					extent,
				),
			};
		} else if (meets(wet, kept.covers)) {
			for (const spot of kept.spots) spot.crossed = undefined;
		}
		spotsMade.set(point.id, kept);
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
		if (same && before !== undefined && !meets(changed, grown(kept.covers, spacingM))) {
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
		const { startX: drawnX, baseline: drawnBaseline, box } = spot;
		setNear.add(set.length, box.minX, box.minY, box.maxX, box.maxY);
		set.push(box);
		// Where the text begins and its baseline runs, from the point the label is drawn about.
		const startX = drawnX - mark.x;
		const baseline = drawnBaseline - mark.y;
		const heightM = marks[own]?.heightM ?? 0;
		const last = cache.items.get(point.id);
		const item =
			last &&
			last.startX === startX &&
			last.baseline === baseline &&
			sameLabel(last.item, point, text, rule, emM, haloM, heightM)
				? last.item
				: labelItem(point, text, rule, emM, haloM, heightM, setting, scale, startX, baseline, {
						minX: box.minX - mark.x,
						minY: box.minY - mark.y,
						maxX: box.maxX - mark.x,
						maxY: box.maxY - mark.y,
					});
		made.set(point.id, { item, startX, baseline });
		items.push(item);
	}
	cache.items = made;
	cache.settings = settingsMade;
	cache.spots = spotsMade;
	cache.placed = placedNow;
	cache.marks = marksNow;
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
	haloM: number,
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
			minX: startX + setting.ink.minX * scale - haloM,
			minY: baseline - setting.ink.maxY * scale - haloM,
			maxX: startX + setting.ink.maxX * scale + haloM,
			maxY: baseline - setting.ink.minY * scale + haloM,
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
	emM: number,
	haloM: number,
	heightM: number,
): boolean {
	return (
		label.text === text &&
		label.face === rule.face &&
		label.emM === emM &&
		label.color === rule.color &&
		label.halo?.color === rule.halo.color &&
		label.halo.widthM === haloM &&
		label.halo.opacity === rule.halo.opacity &&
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
	emM: number,
	haloM: number,
	heightM: number,
	setting: Setting,
	scale: number,
	startX: number,
	baseline: number,
	bounds: Bounds,
): LabelItem {
	const halo = { color: rule.halo.color, widthM: haloM, opacity: rule.halo.opacity };
	const key = new Fingerprint()
		.addString(text)
		.addString(rule.face)
		.addNumber(emM)
		.addString(rule.color)
		.addString(halo.color)
		.addNumber(halo.widthM)
		.addNumber(halo.opacity)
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
		face: rule.face,
		emM,
		color: rule.color,
		halo,
		glyphs,
		bounds,
	};
}
