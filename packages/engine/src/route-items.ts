// What a derive makes of the routes (DATA_MODEL §6 step 5): each one's way, kept while what it
// was found by stands, and from the way what the scene draws: the line where it is in sight,
// the stretches of it that run over water told apart, and a bridge at each watercourse it
// crosses.
import type {
	ClassId,
	LineStyle,
	RouteClass,
	RouteGenerator,
	RoutingProfile,
	StylePack,
} from '@map/packs';
import {
	type Bounds,
	type HiddenEnds,
	type LineItem,
	type LineLook,
	type LineRun,
	type MarkItem,
	SURFACE_TILE_CELLS,
} from '@map/scene';
import { Fingerprint, hashString } from '@map/shared';
import { bridgesOf, graded, type LaidWay } from './bridges';
import { wetOf } from './course-water';
import { distance } from './geometry';
import {
	alongOf,
	findWay,
	reachingVias,
	type Way,
	type WayGround,
	type WayView,
	wanderReachM,
	wayViewFor,
} from './routes';
import type { Cover } from './terrain/cover';
import { type GroundReader, groundReader, type Heights, tileKey } from './terrain/heightfield';
import type { Watercourse } from './terrain/watercourses';

/**
 * What an end of a route holds on to: a settlement or a site, by the id of the entity it is
 * named by, or another route, by its feature's id.
 */
export type RouteEnd = { point: string } | { route: string };

/** A route as it was drawn. */
export interface RouteFeature {
	/** The feature's id. */
	id: string;
	classId: ClassId;
	/** The stroke it was drawn with: x, y pairs in world meters. */
	path: Float64Array;
	/** How far from its stroke the way may run. */
	corridorM: number;
	/**
	 * What it was drawn from and to. An end that holds on to a point feature lies where that
	 * stands; one that holds on to another route lies on that route's way, at the point of it
	 * nearest where the end was drawn.
	 */
	from?: RouteEnd;
	to?: RouteEnd;
	/** The entity it is named by, where it has a name of its own. */
	entityId?: string;
	/** Points its way must pass, x, y pairs in order along it: where its bends were dragged (D10). */
	vias?: Float64Array;
}

/** The id of the line a route is drawn with over land. */
export function routeLineId(id: string): string {
	return `route/${id}`;
}

/** The id of the line a route is drawn with over a lake or the sea. */
export function routeAfloatLineId(id: string): string {
	return `${routeLineId(id)}/afloat`;
}

/** How a route is drawn over water: with its dashes and no ties, and with what its style changes there. */
export function afloatStyle(style: LineStyle): LineStyle {
	return { ...style, ties: undefined, ...style.afloat };
}

/** The id of the line a route's name is set along: the one over land, unless it is drawn over water alone. */
export function namedLineId(id: string, style: LineStyle | undefined): string {
	return style?.onlyAfloat ? routeAfloatLineId(id) : routeLineId(id);
}

/** What a derive says of a route, beside what the scene draws of it. */
export interface RouteFound {
	/** The feature's id. */
	id: string;
	/** How long its way is over the ground. */
	lengthM: number;
}

export interface RouteView {
	generator: RouteGenerator;
	/** The classes of route the world's content pack has: each names its routing profile. */
	classes: readonly RouteClass[];
	style: Pick<StylePack, 'routes' | 'bridge'>;
	/** The world's seed: where a way wanders is anchored to the world by it. */
	seed: number;
	metersPerMm: number;
	/** The scene's tilt: map meters the ground is drawn up the page per meter of height. */
	liftPerM: number;
	/** The tallest the ground can stand: nothing hides a line from farther off than this is lifted. */
	maxHeightM: number;
	/** The world's bounds. */
	extent: Bounds;
}

export const ROUTE_ITEMS = {
	/** Where a line goes out of sight is found to within its spacing halved this many times. */
	sightCuts: 5,
	/** The steepest slant a line is cut at where ground hides it (see `HiddenEnds`). */
	mostSlant: 2,
	/** A stretch hidden for less than this on paper is drawn through: cut there, a line looks broken and not covered. */
	leastHiddenMm: 0.7,
} as const;

/** A height is read from the cells round a point: a route reads this many cells past its reach. */
const READ_PAD_CELLS = 2;
/**
 * A route's stroke is read in boxes no longer than this many times its reach. One box round a
 * long road drawn corner to corner would hold most of a map: every change in it would have
 * the way found again.
 */
const READ_BOX_OF_REACH = 2;

const HALF = 0.5;
/** The ends of a route, in the order its stroke runs. */
const ENDS = ['from', 'to'] as const;

/**
 * Where an end that holds on to another route lies: the point of that route's way nearest
 * where the end was drawn. Found again only when that way, or where the end was drawn, is
 * another.
 */
interface Join {
	/** The route held on to, as it was made. */
	on: Kept;
	drawnX: number;
	drawnY: number;
	x: number;
	y: number;
}

/** What was made of a route, and what it was made from. */
interface Kept {
	classId: ClassId;
	corridorM: number;
	vias: Float64Array | undefined;
	/** The stroke its way was found for, with its ends where the things it was drawn between stood. */
	stroke: Float64Array;
	/** Where each of its ends joins another route, for an end that does. */
	joins: [Join | undefined, Join | undefined];
	/**
	 * The parts of the world it read, box after box along its stroke: the ground within its
	 * reach and south of it, and the water there.
	 */
	reads: readonly Bounds[];
	/** The box round them all: what lies outside it lies in none of them. */
	read: Bounds;
	lines: LineItem[];
	marks: MarkItem[];
	way: Way | undefined;
	/** How long the way is over the ground. */
	lengthM: number;
}

/** Whether two routes must pass the same points: none and none are the same. */
function sameVias(a: Float64Array | undefined, b: Float64Array | undefined): boolean {
	if (!a || !b) return (a?.length ?? 0) === 0 && (b?.length ?? 0) === 0;
	return a.length === b.length && a.every((value, k) => value === b[k]);
}

/** Results reused between derives. */
export class RouteCache {
	kept = new Map<string, Kept>();
	/** How many ways were found: the rest were kept. */
	found = 0;
	/**
	 * What everything kept was made with: the tiles of the ground and its cover, and the watercourses, each
	 * the very object it was, and what is the same for every route, as written out.
	 */
	tiles: ReadonlyMap<string, unknown> = new Map();
	cover: Cover = new Map();
	courses: ReadonlySet<Watercourse> = new Set();
	common = '';
}

/** What a derive makes of the routes. */
export interface Routed {
	/** The routes' lines, in the order the routes were given: each over land, then over water. */
	lines: LineItem[];
	/** A bridge for each watercourse a route crosses in sight. */
	marks: MarkItem[];
	/** Each route's way over the ground, by its id; none for one that has no way. */
	ways: Map<string, Way>;
	/** How long each of those ways is, in the order the routes were given. */
	found: RouteFound[];
}

/**
 * The least room a way has to either side of its stroke at a map's scale: a route drawn with
 * less is given this much.
 */
export function leastCorridorM(
	{ leastCorridorMm, stepMm }: RouteGenerator,
	metersPerMm: number,
): number {
	// A way steps to the lattice points round it, the farthest a diagonal step away.
	return Math.max(leastCorridorMm, stepMm * Math.SQRT2) * metersPerMm;
}

/** A line's look at the map's scale. */
function lookOf(
	{
		widthMm,
		color,
		opacity,
		rim,
		dashMm,
		ties,
	}: Pick<LineStyle, 'widthMm' | 'color' | 'opacity' | 'rim' | 'dashMm' | 'ties'>,
	metersPerMm: number,
): LineLook {
	return {
		widthM: widthMm * metersPerMm,
		color,
		...(opacity === undefined ? {} : { opacity }),
		...(rim ? { rim: { widthM: rim.widthMm * metersPerMm, color: rim.color } } : {}),
		...(dashMm ? { dashM: [dashMm[0] * metersPerMm, dashMm[1] * metersPerMm] as const } : {}),
		...(ties
			? {
					ties: {
						everyM: ties.everyMm * metersPerMm,
						lengthM: ties.lengthMm * metersPerMm,
						widthM: ties.widthMm * metersPerMm,
					},
				}
			: {}),
	};
}

function overlap(a: Bounds, b: Bounds): boolean {
	return a.maxX >= b.minX && a.minX <= b.maxX && a.maxY >= b.minY && a.minY <= b.maxY;
}

/** Whether a part of the world meets any of the boxes a route read. */
function wasRead(part: Bounds, { read, reads }: Pick<Kept, 'read' | 'reads'>): boolean {
	return overlap(part, read) && reads.some((box) => overlap(part, box));
}

/**
 * The boxes a stroke is read in, in order along it: each round a run of it that spans no more
 * than `spanM` either way, widened by `reachM` and, to the south, by `southM` more: ground
 * south of a way can stand between it and the viewer. Every stretch of the stroke lies in one
 * of them, so whatever lies within `reachM` of the stroke lies in one too.
 */
function readBoxes(stroke: Float64Array, reachM: number, spanM: number, southM: number): Bounds[] {
	const boxes: Bounds[] = [];
	let run: Bounds | undefined;
	const close = () => {
		if (!run) return;
		boxes.push({
			minX: run.minX - reachM,
			minY: run.minY - reachM,
			maxX: run.maxX + reachM,
			maxY: run.maxY + reachM + southM,
		});
	};
	for (let k = 0; k + 3 < stroke.length; k += 2) {
		const ax = stroke[k] ?? 0;
		const ay = stroke[k + 1] ?? 0;
		const bx = stroke[k + 2] ?? 0;
		const by = stroke[k + 3] ?? 0;
		// A long stretch is taken in pieces: a straight road is two points however far it runs.
		const pieces = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) / spanM));
		for (let piece = 0; piece < pieces; piece++) {
			const fromX = ax + ((bx - ax) * piece) / pieces;
			const fromY = ay + ((by - ay) * piece) / pieces;
			const toX = piece + 1 === pieces ? bx : ax + ((bx - ax) * (piece + 1)) / pieces;
			const toY = piece + 1 === pieces ? by : ay + ((by - ay) * (piece + 1)) / pieces;
			const minX = Math.min(run?.minX ?? fromX, fromX, toX);
			const minY = Math.min(run?.minY ?? fromY, fromY, toY);
			const maxX = Math.max(run?.maxX ?? fromX, fromX, toX);
			const maxY = Math.max(run?.maxY ?? fromY, fromY, toY);
			if (run && (maxX - minX > spanM || maxY - minY > spanM)) {
				close();
				run = {
					minX: Math.min(fromX, toX),
					minY: Math.min(fromY, toY),
					maxX: Math.max(fromX, toX),
					maxY: Math.max(fromY, toY),
				};
			} else {
				run = { minX, minY, maxX, maxY };
			}
		}
	}
	close();
	return boxes;
}

/** The box round some boxes. */
function around(boxes: readonly Bounds[]): Bounds {
	const all = {
		minX: Number.POSITIVE_INFINITY,
		minY: Number.POSITIVE_INFINITY,
		maxX: Number.NEGATIVE_INFINITY,
		maxY: Number.NEGATIVE_INFINITY,
	};
	for (const { minX, minY, maxX, maxY } of boxes) {
		all.minX = Math.min(all.minX, minX);
		all.minY = Math.min(all.minY, minY);
		all.maxX = Math.max(all.maxX, maxX);
		all.maxY = Math.max(all.maxY, maxY);
	}
	return all;
}

/**
 * The parts of the world that are not what they were when the routes were last made: every
 * tile of ground or of its cover that is another object, come or gone, and the reach of every watercourse
 * that is. A route that read none of them reads now what it read then.
 */
function changedSince(
	cache: RouteCache,
	heights: Heights,
	cover: Cover,
	courses: readonly Watercourse[],
): Bounds[] {
	const changed: Bounds[] = [];
	const span = SURFACE_TILE_CELLS * heights.cellM;
	const tileBounds = (key: string): Bounds => {
		const [ti = 0, tj = 0] = key.split(',').map(Number);
		return { minX: ti * span, minY: tj * span, maxX: (ti + 1) * span, maxY: (tj + 1) * span };
	};
	const differ = (now: ReadonlyMap<string, unknown>, before: ReadonlyMap<string, unknown>) => {
		if (now === before) return;
		for (const [key, tile] of now) if (before.get(key) !== tile) changed.push(tileBounds(key));
		for (const key of before.keys()) if (!now.has(key)) changed.push(tileBounds(key));
	};
	differ(heights.tiles, cache.tiles);
	differ(cover, cache.cover);
	const now = new Set(courses);
	for (const course of courses) {
		const bounds = cache.courses.has(course) ? undefined : wetOf(course)?.bounds;
		if (bounds) changed.push(bounds);
	}
	for (const course of cache.courses) {
		const bounds = now.has(course) ? undefined : wetOf(course)?.bounds;
		if (bounds) changed.push(bounds);
	}
	return changed;
}

/**
 * Whether the ground at a point is in sight: no ground nearer the viewer is drawn over it.
 * Going south along a column the ground runs straight between cell centers, and so does where
 * it is drawn, so the centers are all that need looking at: what `seenGroundY` reads.
 */
function inSight(
	ground: GroundReader,
	x: number,
	y: number,
	heightM: number,
	{ liftPerM, maxHeightM }: Pick<RouteView, 'liftPerM' | 'maxHeightM'>,
	cellM: number,
): boolean {
	const drawnAt = y - heightM * liftPerM;
	// Ground this far south or farther would have to stand taller than any can to reach it.
	const farthest = y + (maxHeightM - heightM) * liftPerM;
	for (let j = Math.floor(y / cellM - HALF) + 1; (j + HALF) * cellM <= farthest; j++) {
		const south = (j + HALF) * cellM;
		if (south - ground.heightAt(x, south) * liftPerM < drawnAt) return false;
	}
	return true;
}

interface Sighted {
	xs: Float64Array;
	ys: Float64Array;
	heights: Float32Array;
	seen: Uint8Array;
	/** How far along the line each point lies, as the line is drawn on the page. */
	along: Float64Array;
	/** The way with those heights, as its bridges are drawn from it. */
	laid: LaidWay;
}

/** Takes each stretch hidden between two that are in sight, where it is shorter than `leastM`, as in sight. */
function showShortGaps(seen: Uint8Array, along: Float64Array, leastM: number): void {
	let shown = -1;
	for (let k = 0; k < seen.length; k++) {
		if (!seen[k]) continue;
		const gapM = shown < 0 ? Number.POSITIVE_INFINITY : (along[k] ?? 0) - (along[shown] ?? 0);
		if (k - shown > 1 && gapM < leastM) seen.fill(1, shown + 1, k);
		shown = k;
	}
}

function sighted(way: Way, ground: GroundReader, view: RouteView, cellM: number): Sighted {
	const count = way.points.length / 2;
	const xs = new Float64Array(count);
	const ys = new Float64Array(count);
	const heights = new Float32Array(count);
	const seen = new Uint8Array(count);
	const along = new Float64Array(count);
	for (let k = 0; k < count; k++) {
		const x = way.points[k * 2] ?? 0;
		const y = way.points[k * 2 + 1] ?? 0;
		const heightM = ground.heightAt(x, y);
		xs[k] = x;
		ys[k] = y;
		heights[k] = heightM;
		seen[k] = inSight(ground, x, y, heightM, view, cellM) ? 1 : 0;
	}
	const alongM = alongOf(way);
	const level = graded({ way, alongM, heightsM: heights }, view.metersPerMm);
	for (let k = 1; k < count; k++) {
		const rise = ((level[k - 1] ?? 0) - (level[k] ?? 0)) * view.liftPerM;
		along[k] =
			(along[k - 1] ?? 0) +
			distance((xs[k] ?? 0) - (xs[k - 1] ?? 0), (ys[k] ?? 0) - (ys[k - 1] ?? 0) + rise);
	}
	showShortGaps(seen, along, ROUTE_ITEMS.leastHiddenMm * view.metersPerMm);
	return { xs, ys, heights: level, seen, along, laid: { way, alongM, heightsM: level } };
}

/**
 * The stretches of a way that are in sight and run over land, or over water: each a run of
 * the way's points, cut where the way goes behind nearer ground.
 */
function runsOf(
	way: Way,
	{ xs, ys, heights, seen, along }: Sighted,
	afloat: boolean,
	/** Half the line's drawn width, including its rim. */
	halfM: number,
	ground: GroundReader,
	view: RouteView,
	cellM: number,
): LineRun[] {
	const runs: LineRun[] = [];
	let points: number[] = [];
	let heightsM: number[] = [];
	let fromM = 0;
	let ends: HiddenEnds = {};
	const close = () => {
		if (points.length >= 4) {
			runs.push({
				points: Float64Array.from(points),
				heightsM: Float32Array.from(heightsM),
				fromM,
				...(ends.start === undefined && ends.end === undefined ? {} : { hidden: ends }),
			});
		}
		points = [];
		heightsM = [];
		ends = {};
	};
	/** The point of a stretch where the way goes out of sight, between an end in sight and one that is not. */
	const edgeOfSight = (shown: number, hidden: number) => {
		let near = 0;
		let far = 1;
		for (let cut = 0; cut < ROUTE_ITEMS.sightCuts; cut++) {
			const t = (near + far) / 2;
			const x = (xs[shown] ?? 0) + ((xs[hidden] ?? 0) - (xs[shown] ?? 0)) * t;
			const y = (ys[shown] ?? 0) + ((ys[hidden] ?? 0) - (ys[shown] ?? 0)) * t;
			if (inSight(ground, x, y, ground.heightAt(x, y), view, cellM)) near = t;
			else far = t;
		}
		const between = (values: ArrayLike<number>) =>
			(values[shown] ?? 0) + ((values[hidden] ?? 0) - (values[shown] ?? 0)) * near;
		const edge = { x: between(xs), y: between(ys), heightM: between(heights), t: near };
		return { ...edge, slant: slantAt(edge, shown, hidden) };
	};
	/** The slant of the ground that hides the line at an edge, measured where it hides each side of the line. */
	const slantAt = (
		{ x, y, heightM }: { x: number; y: number; heightM: number },
		shown: number,
		hidden: number,
	): number => {
		const onPage = (k: number) => (ys[k] ?? 0) - (heights[k] ?? 0) * view.liftPerM;
		const goesX = (xs[hidden] ?? 0) - (xs[shown] ?? 0);
		const goesY = onPage(hidden) - onPage(shown);
		const length = distance(goesX, goesY);
		if (!(length > 0)) return 0;
		/** Whether nearer ground hides the page at this offset along the line and to its right. */
		const isHidden = (onM: number, rightM: number) =>
			!inSight(
				ground,
				x + (goesX * onM - goesY * rightM) / length,
				y + (goesY * onM + goesX * rightM) / length,
				heightM,
				view,
				cellM,
			);
		const hiddenFrom = (rightM: number) => {
			const reachM = halfM * ROUTE_ITEMS.mostSlant;
			let [near, far] = [-reachM, reachM];
			if (isHidden(near, rightM)) return near;
			if (!isHidden(far, rightM)) return far;
			for (let cut = 0; cut < ROUTE_ITEMS.sightCuts; cut++) {
				const middle = (near + far) / 2;
				if (isHidden(middle, rightM)) far = middle;
				else near = middle;
			}
			return (near + far) / 2;
		};
		return (hiddenFrom(halfM) - hiddenFrom(-halfM)) / (2 * halfM);
	};
	const count = xs.length;
	for (let k = 0; k + 1 < count; k++) {
		const next = k + 1;
		const drawn = (way.afloat[k] === 1) === afloat;
		const from = seen[k] === 1;
		const to = seen[next] === 1;
		if (!drawn || (!from && !to)) {
			close();
			continue;
		}
		const length = (along[next] ?? 0) - (along[k] ?? 0);
		if (from && points.length === 0) {
			points.push(xs[k] ?? 0, ys[k] ?? 0);
			heightsM.push(heights[k] ?? 0);
			fromM = along[k] ?? 0;
		}
		if (from && to) {
			points.push(xs[next] ?? 0, ys[next] ?? 0);
			heightsM.push(heights[next] ?? 0);
		} else if (from) {
			const edge = edgeOfSight(k, next);
			points.push(edge.x, edge.y);
			heightsM.push(edge.heightM);
			ends.end = edge.slant;
			close();
		} else {
			const edge = edgeOfSight(next, k);
			close();
			points.push(edge.x, edge.y, xs[next] ?? 0, ys[next] ?? 0);
			heightsM.push(edge.heightM, heights[next] ?? 0);
			fromM = (along[next] ?? 0) - length * edge.t;
			ends.start = edge.slant;
		}
	}
	close();
	return runs;
}

/** Stands for an end that is not hidden in a line's key. No slant has this value. */
const NOT_HIDDEN = Number.POSITIVE_INFINITY;

/** The scene's items for one route: its line over land, its line over water, and its bridges. */
function itemsOf(
	{ id, classId }: RouteFeature,
	way: Way,
	ground: GroundReader,
	view: RouteView,
	cellM: number,
): { lines: LineItem[]; marks: MarkItem[] } {
	const style = view.style.routes[classId];
	if (!style) return { lines: [], marks: [] };
	const sight = sighted(way, ground, view, cellM);
	const lines: LineItem[] = [];
	const looks = [
		...(style.onlyAfloat
			? []
			: [{ id: routeLineId(id), afloat: false, look: lookOf(style, view.metersPerMm) }]),
		{
			id: routeAfloatLineId(id),
			afloat: true,
			look: lookOf(afloatStyle(style), view.metersPerMm),
		},
	];
	for (const { id: lineId, afloat, look } of looks) {
		const halfM = look.widthM * HALF + (look.rim?.widthM ?? 0);
		const runs = runsOf(way, sight, afloat, halfM, ground, view, cellM);
		if (runs.length === 0) continue;
		const key = new Fingerprint().addString(JSON.stringify(look));
		for (const run of runs) {
			key.add(run.points.length).addNumber(run.fromM);
			key.addNumber(run.hidden?.start ?? NOT_HIDDEN).addNumber(run.hidden?.end ?? NOT_HIDDEN);
			for (const value of run.points) key.addNumber(value);
			for (const value of run.heightsM) key.addNumber(value);
		}
		lines.push({ id: lineId, provenance: [id], key: key.digest(), look, runs });
	}
	const marks: MarkItem[] = [];
	const roadHalfM = (style.widthMm * HALF + (style.rim?.widthMm ?? 0)) * view.metersPerMm;
	const brookM = view.generator.brookMm * view.metersPerMm;
	const bridges = bridgesOf(sight.laid, roadHalfM, view.style.bridge, { ...view, brookM });
	for (const [index, bridge] of bridges) {
		const { x, y, heightM, shapes } = bridge;
		if (!inSight(ground, x, y, heightM, view, cellM)) continue;
		const key = new Fingerprint()
			.addString(JSON.stringify(shapes))
			.addNumber(x)
			.addNumber(y)
			.addNumber(heightM)
			.digest();
		marks.push({ id: `bridge/${id}/${index}`, provenance: [id], key, x, y, heightM, shapes });
	}
	return { lines, marks };
}

/** A reader of how densely cover stands at a point, 0 to 1: as the cell it lies in has it. */
function coverReader(cover: Cover, cellM: number): (x: number, y: number) => number {
	const T = SURFACE_TILE_CELLS;
	// Points read one after another mostly lie in one tile.
	let lastTi = Number.NaN;
	let lastTj = Number.NaN;
	let canopy: Float32Array | undefined;
	return (x, y) => {
		const ci = Math.floor(x / cellM);
		const cj = Math.floor(y / cellM);
		const ti = Math.floor(ci / T);
		const tj = Math.floor(cj / T);
		if (ti !== lastTi || tj !== lastTj) {
			lastTi = ti;
			lastTj = tj;
			canopy = cover.get(tileKey(ti, tj))?.canopy;
		}
		return canopy?.[(cj - tj * T) * T + ci - ti * T] ?? 0;
	};
}

/** The point of a way nearest a point: where a route that holds on to the way joins it. */
function nearestOn({ points }: Way, x: number, y: number): { x: number; y: number } {
	let nearest = { x: points[0] ?? x, y: points[1] ?? y };
	let least = Number.POSITIVE_INFINITY;
	for (let k = 0; k + 3 < points.length; k += 2) {
		const ax = points[k] ?? 0;
		const ay = points[k + 1] ?? 0;
		const alongX = (points[k + 2] ?? 0) - ax;
		const alongY = (points[k + 3] ?? 0) - ay;
		const lengthSquared = alongX * alongX + alongY * alongY;
		const t =
			lengthSquared > 0
				? Math.min(1, Math.max(0, ((x - ax) * alongX + (y - ay) * alongY) / lengthSquared))
				: 0;
		const onX = ax + alongX * t;
		const onY = ay + alongY * t;
		const away = (x - onX) * (x - onX) + (y - onY) * (y - onY);
		if (away < least) {
			least = away;
			nearest = { x: onX, y: onY };
		}
	}
	return nearest;
}

/**
 * The order the routes are made in: each after the routes its ends hold on to, so that an
 * end finds the way it lies on already made. Routes that hold on to one another in a ring
 * come last, in the order given: where the ring would close, an end holds on to nothing.
 */
function inMakingOrder(features: readonly RouteFeature[]): readonly RouteFeature[] {
	const joins = ({ from, to }: RouteFeature) =>
		(from !== undefined && 'route' in from) || (to !== undefined && 'route' in to);
	if (!features.some(joins)) return features;
	const indexOf = new Map(features.map(({ id }, index) => [id, index]));
	const awaitedBy: number[][] = features.map(() => []);
	const awaits = features.map(() => 0);
	features.forEach((feature, index) => {
		for (const end of ENDS) {
			const held = feature[end];
			const on = held !== undefined && 'route' in held ? indexOf.get(held.route) : undefined;
			if (on === undefined || on === index) continue;
			awaitedBy[on]?.push(index);
			awaits[index] = (awaits[index] ?? 0) + 1;
		}
	});
	const order: number[] = [];
	awaits.forEach((count, index) => {
		if (count === 0) order.push(index);
	});
	for (let made = 0; made < order.length; made++) {
		for (const next of awaitedBy[order[made] ?? 0] ?? []) {
			awaits[next] = (awaits[next] ?? 0) - 1;
			if (awaits[next] === 0) order.push(next);
		}
	}
	awaits.forEach((count, index) => {
		if (count > 0) order.push(index);
	});
	return order.flatMap((index) => features[index] ?? []);
}

/**
 * The routes as the scene draws them. A route drawn from or to a point feature begins or ends
 * where that feature stands now; one drawn from or to another route, on that route's way as
 * it is found now. A route is found again when its stroke, its ends, its class, the ground
 * within its reach (and south of it as far as ground can hide it) or the water there
 * changes, and is kept otherwise: on a derive that changed none of that, a route costs a
 * look at its stroke.
 */
export function routedItems(
	features: readonly RouteFeature[],
	standings: ReadonlyMap<string, { x: number; y: number }>,
	heights: Heights,
	cover: Cover,
	courses: readonly Watercourse[],
	view: RouteView,
	cache: RouteCache,
): Routed {
	const { generator, metersPerMm } = view;
	const wayView: WayView = {
		stepM: generator.stepMm * metersPerMm,
		leastCorridorM: leastCorridorM(generator, metersPerMm),
		straightenWithin: generator.straightenWithin,
		roundM: generator.roundMm * metersPerMm,
		roundPoints: generator.roundPoints,
		roundPastM: generator.roundPastMm * metersPerMm,
		easeM: generator.easeMm * metersPerMm,
		brookM: generator.brookMm * metersPerMm,
		wanderM: generator.wanderMm * metersPerMm,
		wanderWavelengthM: generator.wanderWavelengthMm * metersPerMm,
		wanderBends: generator.wanderBends,
		wanderSeed: hashString('route/wander', view.seed),
		cellM: heights.cellM,
		metersPerMm,
		extent: view.extent,
	};
	// Told by what they say and not by which objects they are: the engine's worker is sent the
	// packs as a copy with every derive.
	const common = JSON.stringify([
		generator,
		view.classes,
		view.style.routes,
		view.style.bridge,
		view.seed,
		metersPerMm,
		view.liftPerM,
		view.maxHeightM,
		view.extent,
		heights.cellM,
	]);
	const comparable = cache.common === common;
	const changed = comparable ? changedSince(cache, heights, cover, courses) : [];
	const ground: WayGround = {
		...groundReader(heights),
		coverAt: coverReader(cover, heights.cellM),
	};
	const kept = new Map<string, Kept>();
	// A height between cell centers is read from the cells on either side of it.
	const reachOfRead = heights.cellM * READ_PAD_CELLS;
	for (const feature of inMakingOrder(features)) {
		const last = comparable ? cache.kept.get(feature.id) : undefined;
		// The stroke with its ends where the things it was drawn between stand now.
		const stroke = Float64Array.from(feature.path);
		const joins: Kept['joins'] = [undefined, undefined];
		ENDS.forEach((end, which) => {
			const held = feature[end];
			if (held === undefined || stroke.length < 2) return;
			const at = which === 0 ? 0 : stroke.length - 2;
			let stand: { x: number; y: number } | undefined;
			if ('point' in held) stand = standings.get(held.point);
			else {
				// A route not yet made holds on to this one in turn: here the ring is left open.
				const on = kept.get(held.route);
				if (on?.way) {
					const drawnX = stroke[at] ?? 0;
					const drawnY = stroke[at + 1] ?? 0;
					const before = last?.joins[which];
					const join =
						before?.on === on && before.drawnX === drawnX && before.drawnY === drawnY
							? before
							: { on, drawnX, drawnY, ...nearestOn(on.way, drawnX, drawnY) };
					joins[which] = join;
					stand = join;
				}
			}
			if (stand) {
				stroke[at] = stand.x;
				stroke[at + 1] = stand.y;
			}
		});
		let made =
			last &&
			last.classId === feature.classId &&
			last.corridorM === feature.corridorM &&
			sameVias(last.vias, feature.vias) &&
			last.stroke.length === stroke.length &&
			last.stroke.every((value, k) => value === stroke[k]) &&
			!changed.some((part) => wasRead(part, last))
				? last
				: undefined;
		// A route kept as it was is still told by what its ends lie on now.
		if (made) made.joins = joins;
		else {
			const profile: RoutingProfile | undefined =
				generator.profiles[view.classes.find(({ id }) => id === feature.classId)?.profile ?? ''];
			const reachM =
				Math.max(feature.corridorM, wayView.leastCorridorM) +
				wayView.stepM * 2 +
				reachOfRead +
				wanderReachM(profile ? wayViewFor(profile, wayView) : wayView);
			const reads = readBoxes(
				feature.vias ? reachingVias(stroke, feature.vias) : stroke,
				reachM,
				reachM * READ_BOX_OF_REACH,
				view.maxHeightM * view.liftPerM,
			);
			const read = around(reads);
			const near = courses.filter((course) => {
				const bounds = wetOf(course)?.bounds;
				return bounds !== undefined && wasRead(bounds, { read, reads });
			});
			const way = profile
				? findWay(stroke, feature.corridorM, ground, near, profile, wayView, feature.vias)
				: undefined;
			cache.found += 1;
			made = {
				classId: feature.classId,
				corridorM: feature.corridorM,
				vias: feature.vias,
				stroke,
				joins,
				reads,
				read,
				way,
				lengthM: way ? (alongOf(way).at(-1) ?? 0) : 0,
				...(way ? itemsOf(feature, way, ground, view, heights.cellM) : { lines: [], marks: [] }),
			};
		}
		kept.set(feature.id, made);
	}
	const routed: Routed = { lines: [], marks: [], ways: new Map(), found: [] };
	for (const { id } of features) {
		const made = kept.get(id);
		if (!made) continue;
		routed.lines.push(...made.lines);
		routed.marks.push(...made.marks);
		if (!made.way) continue;
		routed.ways.set(id, made.way);
		routed.found.push({ id, lengthM: made.lengthM });
	}
	cache.kept = kept;
	cache.tiles = heights.tiles;
	cache.cover = cover;
	cache.courses = new Set(courses);
	cache.common = common;
	return routed;
}
