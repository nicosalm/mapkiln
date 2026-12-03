// What a derive makes of the routes (DATA_MODEL §6 step 5): each one's way, kept while what it
// was found by stands, and from the way what the scene draws: the line where it is in sight,
// the stretches of it that run over water told apart, and a bridge at each watercourse it
// crosses.
import type {
	BridgeStyle,
	ClassId,
	LineStyle,
	RouteClass,
	RouteGenerator,
	RoutingProfile,
	StylePack,
} from '@map/packs';
import {
	type Bounds,
	type LineItem,
	type LineLook,
	type LineRun,
	type MarkItem,
	type MarkShape,
	SURFACE_TILE_CELLS,
} from '@map/scene';
import { Fingerprint, hashString } from '@map/shared';
import { wetOf } from './course-water';
import { distance } from './geometry';
import {
	type Crossing,
	findWay,
	reachingVias,
	type Way,
	type WayView,
	wanderReachM,
} from './routes';
import { type GroundReader, groundReader, type Heights } from './terrain/heightfield';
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
	sightCuts: 3,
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
/** The two sides of a way a rail stands on, and the two ends of a rail. */
const SIDES = [-1, 1] as const;
/** The ends of a route, in the order its stroke runs. */
const ENDS = ['from', 'to'] as const;
/** A rail's end turns outward by half a right angle: this far along and this far out, of its length. */
const FLARE_TURN = Math.SQRT1_2;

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
	 * What everything kept was made with: the tiles of the ground and the watercourses, each
	 * the very object it was, and what is the same for every route.
	 */
	tiles: ReadonlyMap<string, unknown> = new Map();
	courses: ReadonlySet<Watercourse> = new Set();
	common: readonly unknown[] = [];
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

function sameReads(a: readonly unknown[], b: readonly unknown[]): boolean {
	return a.length === b.length && a.every((read, index) => read === b[index]);
}

/** A line's look at the map's scale. */
function lookOf(
	{ widthMm, color, rim }: LineStyle,
	dashMm: readonly [number, number] | undefined,
	metersPerMm: number,
): LineLook {
	return {
		widthM: widthMm * metersPerMm,
		color,
		...(rim ? { rim: { widthM: rim.widthMm * metersPerMm, color: rim.color } } : {}),
		...(dashMm ? { dashM: [dashMm[0] * metersPerMm, dashMm[1] * metersPerMm] as const } : {}),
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
 * tile of ground that is another object, come or gone, and the reach of every watercourse
 * that is. A route that read none of them reads now what it read then.
 */
function changedSince(
	cache: RouteCache,
	heights: Heights,
	courses: readonly Watercourse[],
): Bounds[] {
	const changed: Bounds[] = [];
	const span = SURFACE_TILE_CELLS * heights.cellM;
	const tileBounds = (key: string): Bounds => {
		const [ti = 0, tj = 0] = key.split(',').map(Number);
		return { minX: ti * span, minY: tj * span, maxX: (ti + 1) * span, maxY: (tj + 1) * span };
	};
	if (heights.tiles !== cache.tiles) {
		for (const [key, tile] of heights.tiles) {
			if (cache.tiles.get(key) !== tile) changed.push(tileBounds(key));
		}
		for (const key of cache.tiles.keys()) {
			if (!heights.tiles.has(key)) changed.push(tileBounds(key));
		}
	}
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
		if (k > 0) {
			const before = k - 1;
			const rise = ((heights[before] ?? 0) - heightM) * view.liftPerM;
			along[k] =
				(along[before] ?? 0) + distance(x - (xs[before] ?? 0), y - (ys[before] ?? 0) + rise);
		}
	}
	return { xs, ys, heights, seen, along };
}

/**
 * The stretches of a way that are in sight and run over land, or over water: each a run of
 * the way's points, cut where the way goes behind nearer ground.
 */
function runsOf(
	way: Way,
	{ xs, ys, heights, seen, along }: Sighted,
	afloat: boolean,
	ground: GroundReader,
	view: RouteView,
	cellM: number,
): LineRun[] {
	const runs: LineRun[] = [];
	let points: number[] = [];
	let heightsM: number[] = [];
	let fromM = 0;
	const close = () => {
		if (points.length >= 4) {
			runs.push({
				points: Float64Array.from(points),
				heightsM: Float32Array.from(heightsM),
				fromM,
			});
		}
		points = [];
		heightsM = [];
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
		const x = (xs[shown] ?? 0) + ((xs[hidden] ?? 0) - (xs[shown] ?? 0)) * near;
		const y = (ys[shown] ?? 0) + ((ys[hidden] ?? 0) - (ys[shown] ?? 0)) * near;
		return { x, y, heightM: ground.heightAt(x, y), t: near };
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
			close();
		} else {
			const edge = edgeOfSight(next, k);
			close();
			points.push(edge.x, edge.y, xs[next] ?? 0, ys[next] ?? 0);
			heightsM.push(edge.heightM, heights[next] ?? 0);
			fromM = (along[next] ?? 0) - length * edge.t;
		}
	}
	close();
	return runs;
}

/** A rail, or the paper under it: a bar this long and this thick, about a point and along a heading. */
function bar(
	centerX: number,
	centerY: number,
	alongX: number,
	alongY: number,
	lengthM: number,
	thickM: number,
	color: MarkShape['color'],
): MarkShape {
	const halfX = (alongX * lengthM) / 2;
	const halfY = (alongY * lengthM) / 2;
	const outX = (-alongY * thickM) / 2;
	const outY = (alongX * thickM) / 2;
	return {
		kind: 'polygon',
		points: [
			centerX - halfX - outX,
			centerY - halfY - outY,
			centerX + halfX - outX,
			centerY + halfY - outY,
			centerX + halfX + outX,
			centerY + halfY + outY,
			centerX - halfX + outX,
			centerY - halfY + outY,
		],
		color,
	};
}

/**
 * A bridge's shapes about the point where the way meets the water: a rail either side of the
 * way, as long as the water is wide and a little more, each turned outward at both ends; the
 * paper under them first.
 */
function bridgeShapes(
	{ alongX, alongY, widthM }: Crossing,
	bridge: BridgeStyle,
	metersPerMm: number,
): MarkShape[] {
	const gapM = bridge.gapMm * metersPerMm;
	const railM = bridge.railMm * metersPerMm;
	const rimM = bridge.rimMm * metersPerMm;
	const flareM = bridge.flareMm * metersPerMm;
	const lengthM = Math.max(bridge.leastMm * metersPerMm, widthM + bridge.pastMm * metersPerMm * 2);
	const bars: { x: number; y: number; alongX: number; alongY: number; lengthM: number }[] = [];
	for (const side of SIDES) {
		// Out from the way to this side: a quarter turn from its heading.
		const outX = -alongY * side;
		const outY = alongX * side;
		const railX = (outX * gapM) / 2;
		const railY = (outY * gapM) / 2;
		bars.push({ x: railX, y: railY, alongX, alongY, lengthM });
		for (const end of SIDES) {
			const turnedX = (alongX * end + outX) * FLARE_TURN;
			const turnedY = (alongY * end + outY) * FLARE_TURN;
			bars.push({
				x: railX + (alongX * end * lengthM) / 2 + (turnedX * flareM) / 2,
				y: railY + (alongY * end * lengthM) / 2 + (turnedY * flareM) / 2,
				alongX: turnedX,
				alongY: turnedY,
				lengthM: flareM,
			});
		}
	}
	const under = bars.map((each) =>
		bar(
			each.x,
			each.y,
			each.alongX,
			each.alongY,
			each.lengthM + rimM * 2,
			railM + rimM * 2,
			bridge.rim,
		),
	);
	const rails = bars.map((each) =>
		bar(each.x, each.y, each.alongX, each.alongY, each.lengthM, railM, bridge.color),
	);
	return [...under, ...rails];
}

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
		{ id: routeLineId(id), afloat: false, look: lookOf(style, style.dashMm, view.metersPerMm) },
		{
			id: `${routeLineId(id)}/afloat`,
			afloat: true,
			look: lookOf(style, style.afloatDashMm, view.metersPerMm),
		},
	];
	for (const { id: lineId, afloat, look } of looks) {
		const runs = runsOf(way, sight, afloat, ground, view, cellM);
		if (runs.length === 0) continue;
		const key = new Fingerprint().addString(JSON.stringify(look));
		for (const run of runs) {
			key.add(run.points.length).addNumber(run.fromM);
			for (const value of run.points) key.addNumber(value);
			for (const value of run.heightsM) key.addNumber(value);
		}
		lines.push({ id: lineId, provenance: [id], key: key.digest(), look, runs });
	}
	const marks: MarkItem[] = [];
	way.crossings.forEach((crossing, index) => {
		const heightM = ground.heightAt(crossing.x, crossing.y);
		if (!inSight(ground, crossing.x, crossing.y, heightM, view, cellM)) return;
		const shapes = bridgeShapes(crossing, view.style.bridge, view.metersPerMm);
		const key = new Fingerprint()
			.addString(JSON.stringify(shapes))
			.addNumber(crossing.x)
			.addNumber(crossing.y)
			.addNumber(heightM)
			.digest();
		marks.push({
			id: `bridge/${id}/${index}`,
			provenance: [id],
			key,
			x: crossing.x,
			y: crossing.y,
			heightM,
			shapes,
		});
	});
	return { lines, marks };
}

/** How long a way is over the ground. */
function lengthOf({ points }: Way): number {
	let lengthM = 0;
	for (let k = 0; k + 3 < points.length; k += 2) {
		lengthM += distance(
			(points[k + 2] ?? 0) - (points[k] ?? 0),
			(points[k + 3] ?? 0) - (points[k + 1] ?? 0),
		);
	}
	return lengthM;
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
		wanderM: generator.wanderMm * metersPerMm,
		wanderWavelengthM: generator.wanderWavelengthMm * metersPerMm,
		wanderBends: generator.wanderBends,
		wanderSeed: hashString('route/wander', view.seed),
		cellM: heights.cellM,
		metersPerMm,
		extent: view.extent,
	};
	const common = [
		generator,
		view.classes,
		view.style.routes,
		view.style.bridge,
		view.seed,
		metersPerMm,
		view.liftPerM,
		view.maxHeightM,
		JSON.stringify(view.extent),
		heights.cellM,
	];
	const comparable = sameReads(cache.common, common);
	const changed = comparable ? changedSince(cache, heights, courses) : [];
	const ground = groundReader(heights);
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
			const reachM =
				Math.max(feature.corridorM, wayView.leastCorridorM) +
				wayView.stepM * 2 +
				reachOfRead +
				wanderReachM(wayView);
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
			const profile: RoutingProfile | undefined =
				generator.profiles[view.classes.find(({ id }) => id === feature.classId)?.profile ?? ''];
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
				lengthM: way ? lengthOf(way) : 0,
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
	cache.courses = new Set(courses);
	cache.common = common;
	return routed;
}
