// What names are set against on the page: square cells to find what lies near a box, the
// tests of a box against a mark and another box, and a text set in a face with how far its
// ink reaches. Shared by the names set beside marks and those set along lines.
import type { HaloStyle } from '@map/packs';
import type { Bounds, LabelItem } from '@map/scene';
import { type Face, shape } from '@map/text';

export const MM_PER_PT = 25.4 / 72;
export const LABEL_PREFIX = 'label/';

/** How far out from its letters the halo of a name set at this em is drawn. */
export function haloWidthM(
	{ ofEm, leastMm, mostMm }: HaloStyle,
	emM: number,
	metersPerMm: number,
): number {
	return Math.min(Math.max(ofEm * emM, leastMm * metersPerMm), mostMm * metersPerMm);
}

/** The id of a name's own label, the first it is set as: its repeats along a long line add to it. */
export function nameLabelId(entityId: string): string {
	return `${LABEL_PREFIX}${entityId}`;
}
/** A name with no room at its size is tried again at this share of it, and again, down to its style's smallest. */
export const SMALLER_BY = 0.85;
/** A size the steps come to within this many points of a style's smallest is tried: they reach it. */
export const SIZE_EPSILON_PT = 1e-9;

export interface LabelView {
	metersPerMm: number;
	/** How far each meter of height lifts the ground up the page. */
	liftPerM: number;
	/** The world's bounds: no name is set past them. */
	extent: Bounds;
}

/** What names keep clear of tells of it: which it is, a key that changes whenever it does, and where it lies. */
export type SetBefore = Pick<LabelItem, 'id' | 'key' | 'x' | 'y' | 'heightM' | 'bounds'>;

/**
 * Names set before others, which those keep clear of: each label, and for one spaced out across
 * an area what of the page its glyphs cover, by its id. Such a name runs along a bend, and its
 * bounds would bar far more of the page than its glyphs do; any other is barred by its bounds.
 */
export interface NamesBefore {
	labels: readonly SetBefore[];
	boxes?: ReadonlyMap<string, readonly Bounds[]>;
}

export const NO_NAMES_BEFORE: NamesBefore = { labels: [] };

/**
 * A name to be set beside its mark after others: the places round the mark it may stand in, so
 * a name set before it can leave it one.
 */
export interface PlacesRound {
	/** The point whose name it is. */
	id: string;
	/** Its mark's id: of the marks, the one that bars none of its places. */
	markId: string;
	/** In the order they are wanted: what of the page each covers, and whether it lies past the world's edge. */
	places: readonly { box: Bounds; outside: boolean }[];
	/** What of the page any of them covers. */
	covers: Bounds;
}

/** What of the page a name set before covers, drawn where its ground is drawn. */
export function boxesBefore(
	label: SetBefore,
	liftPerM: number,
	boxes?: ReadonlyMap<string, readonly Bounds[]>,
): readonly Bounds[] {
	const own = boxes?.get(label.id);
	if (own) return own;
	const { x, y, heightM, bounds } = label;
	const drawnY = y - heightM * liftPerM;
	return [
		{
			minX: x + bounds.minX,
			minY: drawnY + bounds.minY,
			maxX: x + bounds.maxX,
			maxY: drawnY + bounds.maxY,
		},
	];
}

/** The smallest box round some boxes; an empty box round none. */
export function boxRound(boxes: readonly Bounds[]): Bounds {
	const round = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
	for (const box of boxes) {
		round.minX = Math.min(round.minX, box.minX);
		round.minY = Math.min(round.minY, box.minY);
		round.maxX = Math.max(round.maxX, box.maxX);
		round.maxY = Math.max(round.maxY, box.maxY);
	}
	return round.minX <= round.maxX ? round : { minX: 0, minY: 0, maxX: 0, maxY: 0 };
}

/** A text set in a face, with how far its ink reaches, in font units with y up. */
export interface Setting {
	glyphs: readonly number[];
	offsets: readonly number[];
	advance: number;
	ink: Bounds;
}

/** Things sorted into square cells by the part of the page they cover, to find those near a box. */
export class Near {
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

	add(index: number, minX: number, minY: number, maxX: number, maxY: number): void {
		const { cellM } = this;
		const { minX: x0, minY: y0 } = this.extent;
		this.addCells(
			index,
			Math.floor((minX - x0) / cellM),
			Math.floor((maxX - x0) / cellM),
			Math.floor((minY - y0) / cellM),
			Math.floor((maxY - y0) / cellM),
		);
	}

	/** Sorts a thing into the cells it covers, from one to another across and down. */
	addCells(index: number, fromI: number, toI: number, fromJ: number, toJ: number): void {
		if (index >= this.seen.length) {
			const seen = new Float64Array(Math.max(index + 1, this.seen.length * 2));
			seen.set(this.seen);
			this.seen = seen;
		}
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
		const { cellM } = this;
		const { minX: x0, minY: y0 } = this.extent;
		this.visitCells(
			Math.floor((box.minX - x0) / cellM),
			Math.floor((box.maxX - x0) / cellM),
			Math.floor((box.minY - y0) / cellM),
			Math.floor((box.maxY - y0) / cellM),
			each,
		);
	}

	/** Visits each thing sorted into any of the cells from one to another across and down, once. */
	visitCells(
		fromI: number,
		toI: number,
		fromJ: number,
		toJ: number,
		each: (index: number) => void,
	): void {
		this.stamp += 1;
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

/** The numbers a change keeps: the cells it covers, from and to across, then from and to down. */
const SPAN = 4;
/** No more changes than this are looked through one by one: more are sorted into cells. */
const CHANGES_LOOKED_THROUGH = 32;

/**
 * Where on the page something changed since the last derive, to tell whether a box lies near
 * any of it: in a cell a change covers, as `Near` would find it. On most derives little or
 * nothing changed, so the changes are sorted into no cells while they are few: each is looked
 * at in turn, and the answer is the same.
 */
export class Changes {
	private readonly spans: number[] = [];
	private near?: Near;

	constructor(
		private readonly cellM: number,
		private readonly extent: Bounds,
	) {}

	get count(): number {
		return this.spans.length / SPAN;
	}

	add({ minX, minY, maxX, maxY }: Bounds): void {
		const { cellM, spans } = this;
		const { minX: x0, minY: y0 } = this.extent;
		const fromI = Math.floor((minX - x0) / cellM);
		const toI = Math.floor((maxX - x0) / cellM);
		const fromJ = Math.floor((minY - y0) / cellM);
		const toJ = Math.floor((maxY - y0) / cellM);
		// A box that covers no cell is near nothing.
		if (!(fromI <= toI && fromJ <= toJ)) return;
		this.near?.addCells(this.count, fromI, toI, fromJ, toJ);
		spans.push(fromI, toI, fromJ, toJ);
	}

	/** Whether any change covers a cell the box covers. */
	meets({ minX, minY, maxX, maxY }: Bounds): boolean {
		const { cellM, spans } = this;
		if (spans.length === 0) return false;
		const { minX: x0, minY: y0 } = this.extent;
		const fromI = Math.floor((minX - x0) / cellM);
		const toI = Math.floor((maxX - x0) / cellM);
		const fromJ = Math.floor((minY - y0) / cellM);
		const toJ = Math.floor((maxY - y0) / cellM);
		if (!(fromI <= toI && fromJ <= toJ)) return false;
		if (this.count > CHANGES_LOOKED_THROUGH) {
			let met = false;
			this.sorted().visitCells(fromI, toI, fromJ, toJ, () => {
				met = true;
			});
			return met;
		}
		for (let at = 0; at < spans.length; at += SPAN) {
			if (
				(spans[at] ?? 0) <= toI &&
				fromI <= (spans[at + 1] ?? 0) &&
				(spans[at + 2] ?? 0) <= toJ &&
				fromJ <= (spans[at + 3] ?? 0)
			) {
				return true;
			}
		}
		return false;
	}

	private sorted(): Near {
		if (!this.near) {
			const { spans } = this;
			this.near = new Near(this.cellM, this.extent);
			for (let at = 0; at < spans.length; at += SPAN) {
				this.near.addCells(
					at / SPAN,
					spans[at] ?? 0,
					spans[at + 1] ?? 0,
					spans[at + 2] ?? 0,
					spans[at + 3] ?? 0,
				);
			}
		}
		return this.near;
	}
}

/** The numbers a box keeps: its least x and y, then its most. */
const BOX = 4;
/** Boxes asked about no more often than this in a derive are looked through one by one each time. */
const ASKED_ONE_BY_ONE = 32;

/**
 * Boxes on the page, in the order they were given, to find those that may meet another box:
 * every one that does is found, and others near it may be, so whoever asks tests each. On most
 * derives every name is kept and nothing is asked, so the boxes are sorted into cells only
 * once they have been asked about often; until then each is looked at in turn.
 */
export class NearBoxes {
	private readonly bounds: number[] = [];
	private near?: Near;
	/** How many of the boxes are sorted into cells. */
	private sorted = 0;
	private asked = 0;

	constructor(
		private readonly cellM: number,
		private readonly extent: Bounds,
	) {}

	get count(): number {
		return this.bounds.length / BOX;
	}

	add(minX: number, minY: number, maxX: number, maxY: number): void {
		this.bounds.push(minX, minY, maxX, maxY);
	}

	/** Visits every box that meets this one, by its place in the order they were given, and maybe others near it. */
	visit(box: Bounds, each: (index: number) => void): void {
		const { bounds } = this;
		if (!this.near && this.asked < ASKED_ONE_BY_ONE) {
			this.asked += 1;
			for (let at = 0; at < bounds.length; at += BOX) {
				if (
					(bounds[at] ?? 0) <= box.maxX &&
					box.minX <= (bounds[at + 2] ?? 0) &&
					(bounds[at + 1] ?? 0) <= box.maxY &&
					box.minY <= (bounds[at + 3] ?? 0)
				) {
					each(at / BOX);
				}
			}
			return;
		}
		this.near ??= new Near(this.cellM, this.extent);
		for (let at = this.sorted * BOX; at < bounds.length; at += BOX) {
			this.near.add(
				at / BOX,
				bounds[at] ?? 0,
				bounds[at + 1] ?? 0,
				bounds[at + 2] ?? 0,
				bounds[at + 3] ?? 0,
			);
		}
		this.sorted = this.count;
		this.near.visit(box, each);
	}
}

/** How much of a segment lies inside a box. */
export function lengthInside(ax: number, ay: number, bx: number, by: number, box: Bounds): number {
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

export function meetsCircle(box: Bounds, x: number, y: number, r: number): boolean {
	const dx = Math.max(box.minX - x, 0, x - box.maxX);
	const dy = Math.max(box.minY - y, 0, y - box.maxY);
	return dx * dx + dy * dy < r * r;
}

export function grown({ minX, minY, maxX, maxY }: Bounds, by: number): Bounds {
	return { minX: minX - by, minY: minY - by, maxX: maxX + by, maxY: maxY + by };
}

export function meetsBox(a: Bounds, b: Bounds, apart: number): boolean {
	return (
		a.minX - apart < b.maxX &&
		b.minX - apart < a.maxX &&
		a.minY - apart < b.maxY &&
		b.minY - apart < a.maxY
	);
}

/**
 * A text set in a face, spaced out by `trackingEm` of the em between each two characters: as
 * kept, or set afresh. Either way it is kept for the next derive.
 */
export function setIn(
	face: Face,
	text: string,
	kept: ReadonlyMap<string, Setting>,
	now: Map<string, Setting>,
	trackingEm = 0,
): Setting {
	const key = `${face.id}\n${trackingEm}\n${text}`;
	let setting = now.get(key) ?? kept.get(key);
	if (!setting) {
		const { glyphs, offsets, advance } = shape(face, text, trackingEm);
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
export type Segment = readonly [number, number, number, number];

/**
 * The roads and the water a name keeps off where it can, as segments on the page, sorted into
 * fine cells. Each line and each watercourse gives its segments once, and they are kept for
 * as long as it stands: a change brings in only the segments of what is new and lets go of
 * those of what is gone, and says where on the page that was.
 */
export class Crossings {
	private cells: Near;
	/** Each segment by its number; one let go of is no longer here, though cells may name it. */
	private segments = new Map<number, Segment>();
	/** The line or watercourse each segment came from, by its number. */
	private from = new Map<number, string>();
	/** The numbers of the segments each line or watercourse gave, and what of the page they cover. */
	private readonly sources = new Map<string, { ids: number[]; box: Bounds }>();
	private next = 0;
	/** How many numbers the cells still hold of segments let go of. */
	private gone = 0;
	/** What of the page the sources that came or went at the last update cover. */
	lastChanged: Bounds[] = [];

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
			for (const id of ids) {
				this.segments.delete(id);
				this.from.delete(id);
			}
			this.gone += ids.length;
			this.sources.delete(key);
			changed.push(box);
		}
		for (const [key, give] of wanted) {
			if (this.sources.has(key)) continue;
			const ids: number[] = [];
			const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
			for (const segment of give()) {
				const id = this.file(segment, key);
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
			this.from = new Map();
			this.next = 0;
			for (const [key, source] of this.sources) {
				source.ids = source.ids.flatMap((id) => {
					const segment = segments.get(id);
					return segment ? [this.file(segment, key)] : [];
				});
			}
			this.gone = 0;
		}
		this.lastChanged = changed;
		return changed;
	}

	/** Nothing came or went: the sources are the very ones the segments were last brought up to. */
	rest(): void {
		this.lastChanged = [];
	}

	/** Numbers a segment of a source and sorts it into the cells it crosses. */
	private file(segment: Segment, source: string): number {
		const id = this.next++;
		const [ax, ay, bx, by] = segment;
		this.segments.set(id, segment);
		this.from.set(id, source);
		this.cells.add(id, Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by));
		return id;
	}

	/** Whether any segment near a box, of any source but `except`, passes a test. */
	any(box: Bounds, except: string | undefined, test: (segment: Segment) => boolean): boolean {
		let found = false;
		this.cells.visit(box, (id) => {
			if (found) return;
			const segment = this.segments.get(id);
			if (segment && this.from.get(id) !== except && test(segment)) found = true;
		});
		return found;
	}

	/**
	 * How much road and water lies inside a box, in whole steps `stepM` long: each segment's
	 * part is counted to the nearest step. A sum of whole numbers is the same in any order, so
	 * segments kept through many edits measure as those gathered afresh do, to the last bit.
	 */
	stepsIn(box: Bounds, stepM: number): number {
		let steps = 0;
		this.cells.visit(box, (id) => {
			const segment = this.segments.get(id);
			if (!segment) return;
			steps += Math.round(
				lengthInside(segment[0], segment[1], segment[2], segment[3], box) / stepM,
			);
		});
		return steps;
	}
}
