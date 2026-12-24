// The water of a marsh (PLAN D146): creeks that drain it, and ponds on the ground between them.
// Points stand over the marsh on a lattice anchored to the world, so a stroke somewhere else
// moves none of it. The water at each takes the easiest way out over uneven ground, to a river, a
// lake or the sea, and gathers with what comes the same way: a creek is drawn where enough of it
// has, so every creek leads somewhere, joins others on the way and widens as it goes. Where no
// creek runs, ponds may lie. All of it is watercourses, drawn and carved as rivers are, but
// none is a river: nothing is named by them, and nothing is held to them.
import type { WatercourseGenerator } from '@map/packs';
import { SURFACE_TILE_CELLS } from '@map/scene';
import { cosSin, Fingerprint, hash2, hashString, noise3, toUnit } from '@map/shared';
import { Cheapest } from '../cheapest';
import { distance, type WorldFrame } from '../geometry';
import { placeOf } from '../grid';
import { smoothstep } from '../math';
import { through } from './curve';
import { groundReader, type Heights, type MarshReader } from './heightfield';
import type { Watercourse } from './watercourses';

const T = SURFACE_TILE_CELLS;
const HALF = 0.5;
/** Ground this far into a marsh, 0 to 1, is marsh: what its water keeps to. */
const WITHIN = 0.5;
/**
 * The lattice stands in rows this share of a spacing apart, every other one half a spacing
 * aside: each point has six round it, all as far off.
 */
const ROW_OF_SPACING = Math.sqrt(3) / 2;
/**
 * The ways from a point to the six round it: down and across, for a row that stands aside one
 * more across to the next row. Each stretch belongs to the point it leaves eastward or
 * southward, and is the first, second or third of that point's own.
 */
const WAYS = [
	{ di: 1, dj: 0, stretch: 0, own: true },
	{ di: -1, dj: 0, stretch: 0, own: false },
	{ di: -1, dj: 1, stretch: 1, own: true },
	{ di: 0, dj: -1, stretch: 1, own: false },
	{ di: 0, dj: 1, stretch: 2, own: true },
	{ di: -1, dj: -1, stretch: 2, own: false },
] as const;
/** What a way costs is counted in whole steps, this many to a spacing of the easiest ground. */
const COST_STEPS = 1_000;
/** A creek is drawn through this many pieces from one point to the next. */
const CREEK_PIECES = 7;
/**
 * Creeks run through their points after each is eased toward its neighbors along the way, this
 * many times over: its own place counts this much, each neighbor's once.
 */
const EASINGS = 2;
const OWN_WEIGHT = 2;
/** Where the swings of the plane read the noise: each axis and each size of bend for itself. */
const SWING_Z = { x: 17.7, y: 49.6, finer: 5.3 } as const;
const LIE_Z = 41.7;
const PATCH_Z = 3.1;
/** The shape of a pond: a few round basins run together. */
const POND = {
	/** One lies to either side of the middle one, and for this share of ponds one more beyond. */
	fourthShare: 0.4,
	/** Each is from this share to this as wide as the one it adjoins... */
	leastWide: 0.5,
	mostWide: 0.95,
	/** ...and stands off from its middle by from this share to this of half that one's width. */
	leastOff: 0.55,
	mostOff: 1.5,
	/** Ponds lie across the page, as marsh is drawn on a map, give or take this much as those near them do... */
	lieRad: 0.5,
	/** ...this much each by itself, and this much more from one basin to the next. */
	strayRad: 0.11,
	turnRad: 0.17,
} as const;
/** What each point of the lattice is hashed for: every number it draws has a salt of its own. */
const SALT = {
	x: 0,
	y: 1,
	/** The three stretches a point has of its own. */
	stretch: 2,
	mouth: 5,
	pond: 6,
	headPond: 7,
	size: 8,
	stray: 9,
	fourth: 10,
	/** The basins beside the middle one: each draws three numbers. */
	before: 11,
	after: 14,
	beyond: 17,
} as const;

/** The marshes' water as last worked out: whatever comes out the same is the very object it was. */
export class MarshCache {
	held = new Map<string, Watercourse>();
}

export interface MarshInput {
	/** The ground before any watercourse is carved. */
	ground: Heights;
	courses: readonly Watercourse[];
	generator: WatercourseGenerator;
	frame: WorldFrame;
	metersPerMm: number;
	/** Runs a line that has reached the sea or a lake on until its end is clear of the shore. */
	runOut(points: number[], halfM: number): void;
}

interface Place {
	x: number;
	y: number;
}

const NOWHERE: Place = { x: 0, y: 0 };

/** A line of water before it is laid on the ground. */
interface Line {
	points: number[];
	halves: number[];
}

/** A point of the lattice that stands in a marsh. */
interface Point extends Place {
	i: number;
	j: number;
	/** Whether it stands in a lake or the sea. */
	wet: boolean;
	/** The nearest place on a river that runs beside it, and half the river's width there: its water runs in at once. */
	mouth?: Place & { halfM: number };
	/** The point its water goes on to; none where it has a way out of its own, or none at all. */
	down?: Point;
	/** How many points' water comes this way, its own among them. */
	gathered: number;
	/** Of the points whose water comes to it, the one that brings the most: that one's creek goes on through it. */
	trunk?: Point;
}

/** A marsh's lattice at a map's scale: where its points stand, and the numbers each draws. */
class Lattice {
	readonly spacingM: number;
	readonly #rowM: number;
	readonly #jitter: number;
	readonly #seed: number;

	constructor({ generator: { marsh }, metersPerMm, frame }: MarshInput) {
		this.spacingM = marsh.spacingMm * metersPerMm;
		this.#rowM = this.spacingM * ROW_OF_SPACING;
		this.#jitter = marsh.jitter;
		this.#seed = hashString('marsh/net', frame.seed);
	}

	draw(i: number, j: number, salt: number): number {
		return toUnit(hash2(i, j, this.#seed + salt));
	}

	at(i: number, j: number): Place {
		const aside = (j & 1) * HALF;
		return {
			x: (i + HALF + aside + (this.draw(i, j, SALT.x) - HALF) * this.#jitter) * this.spacingM,
			y: (j + HALF + (this.draw(i, j, SALT.y) - HALF) * this.#jitter) * this.#rowM,
		};
	}

	/** The place whose own part of the plane, before its point is moved, holds a spot or lies beside it. */
	near(x: number, y: number): { i: number; j: number } {
		const j = Math.floor(y / this.#rowM);
		return { i: Math.floor(x / this.spacingM - (j & 1) * HALF), j };
	}

	/** Visits the six places round one, each with a number for how rough the stretch to it is, 0 to 1. */
	around(i: number, j: number, visit: (i: number, j: number, rough: number) => void): void {
		for (const { di, dj, stretch, own } of WAYS) {
			const toI = i + di + (dj === 0 ? 0 : j & 1);
			const toJ = j + dj;
			const salt = SALT.stretch + stretch;
			visit(toI, toJ, own ? this.draw(i, j, salt) : this.draw(toI, toJ, salt));
		}
	}
}

/** The points of every marsh, by their places: those of one on a shore stand in the water beside it too. */
function pointsIn(
	marshes: Heights,
	lattice: Lattice,
	ground: MarshReader,
	inMarsh: (x: number, y: number) => boolean,
): Map<number, Point> {
	const points = new Map<number, Point>();
	const tileM = marshes.cellM * T;
	for (const { ti, tj, marsh } of marshes.tiles.values()) {
		if (!marsh) continue;
		// A point may be moved onto a tile from the places just past its edge.
		const first = lattice.near(ti * tileM, tj * tileM);
		const last = lattice.near((ti + 1) * tileM, (tj + 1) * tileM);
		for (let j = first.j - 1; j <= last.j + 1; j++) {
			for (let i = first.i - 1; i <= last.i + 1; i++) {
				const place = placeOf(i, j);
				if (points.has(place)) continue;
				const { x, y } = lattice.at(i, j);
				if (!inMarsh(x, y)) continue;
				points.set(place, { i, j, x, y, wet: ground.inlandAt(x, y) < 0, gathered: 0 });
			}
		}
	}
	return points;
}

/** Gives each point with a river beside it the nearest place on the river: where its water runs in. */
function findMouths(
	points: ReadonlyMap<number, Point>,
	lattice: Lattice,
	courses: readonly Watercourse[],
	besideM: number,
	inMarsh: (x: number, y: number) => boolean,
): void {
	let [minX, minY] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
	let [maxX, maxY] = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
	for (const { x, y } of points.values()) {
		minX = Math.min(minX, x - besideM);
		maxX = Math.max(maxX, x + besideM);
		minY = Math.min(minY, y - besideM);
		maxY = Math.max(maxY, y + besideM);
	}
	for (const { course, halves } of courses) {
		for (let k = 0; k < halves.length; k++) {
			const halfM = halves[k] ?? 0;
			const x = course[k * 2] ?? 0;
			const y = course[k * 2 + 1] ?? 0;
			if (halfM <= 0 || x < minX || x > maxX || y < minY || y > maxY || !inMarsh(x, y)) continue;
			const consider = (i: number, j: number) => {
				const point = points.get(placeOf(i, j));
				if (!point || point.wet) return;
				const { mouth } = point;
				const leastM = mouth ? distance(mouth.x - point.x, mouth.y - point.y) : besideM;
				if (distance(x - point.x, y - point.y) < leastM) point.mouth = { x, y, halfM };
			};
			const { i, j } = lattice.near(x, y);
			consider(i, j);
			lattice.around(i, j, consider);
		}
	}
}

/**
 * Finds the easiest way out for the water at every point, outward from the rivers, lakes and
 * seas it may leave by, and gathers it. Gives back the points that have one, each after the point its
 * water goes on to.
 */
function drained(
	points: ReadonlyMap<number, Point>,
	lattice: Lattice,
	{ generator: { marsh } }: MarshInput,
	inMarsh: (x: number, y: number) => boolean,
): Point[] {
	const open = new Cheapest();
	const costs = new Map<Point, number>();
	for (const [place, point] of points) {
		if (!point.wet && !point.mouth) continue;
		// Some places along a bank are harder to run out at than others: creeks gather to those that are not.
		const cost = Math.round(
			COST_STEPS * marsh.bankUnevenness * lattice.draw(point.i, point.j, SALT.mouth),
		);
		costs.set(point, cost);
		open.push(place, cost);
	}
	const reached = new Set<Point>();
	while (open.size > 0) {
		const point = points.get(open.pop());
		if (!point || reached.has(point)) continue;
		reached.add(point);
		const soFar = costs.get(point) ?? 0;
		lattice.around(point.i, point.j, (i, j, rough) => {
			const place = placeOf(i, j);
			const next = points.get(place);
			if (!next || next.wet || next.mouth || reached.has(next)) return;
			if (!inMarsh((point.x + next.x) * HALF, (point.y + next.y) * HALF)) return;
			const spacings = distance(next.x - point.x, next.y - point.y) / lattice.spacingM;
			const cost = soFar + Math.round(COST_STEPS * spacings * (1 + marsh.unevenness * rough));
			if (cost >= (costs.get(next) ?? Number.POSITIVE_INFINITY)) return;
			costs.set(next, cost);
			next.down = point;
			open.push(place, cost);
		});
	}
	const inOrder = [...reached];
	for (let k = inOrder.length - 1; k >= 0; k--) {
		const point = inOrder[k];
		if (!point) continue;
		point.gathered += 1;
		const { down } = point;
		if (!down) continue;
		down.gathered += point.gathered;
		if (point.gathered > (down.trunk?.gathered ?? 0)) down.trunk = point;
	}
	return inOrder;
}

/**
 * The points each creek runs through, from its head to the river, the lake, the sea or the
 * larger creek it runs into. One with nothing between its head and its end is left out: it would
 * be a hair on the bank.
 */
function creeksAmong(points: readonly Point[], leastGathered: number): Point[][] {
	const flows = (point: Point) => !point.wet && point.gathered >= leastGathered;
	const fed = new Set<Point>();
	for (const point of points) if (point.down && flows(point)) fed.add(point.down);
	return points
		.filter((point) => flows(point) && !fed.has(point))
		.map((head) => {
			const creek = [head];
			for (let point = head; point.down; point = point.down) {
				creek.push(point.down);
				if (point.down.trunk !== point || !flows(point.down)) break;
			}
			return creek;
		})
		.filter(({ length }) => length > 2);
}

/** Where creeks run through each of their points: eased along the way, so they run in curves and still meet where they met. */
function easedAlong(creeks: readonly (readonly Point[])[]): Map<Point, Place> {
	let places = new Map<Point, Place>();
	for (const point of creeks.flat()) places.set(point, point.mouth ?? point);
	for (let easing = 0; easing < EASINGS; easing++) {
		const eased = new Map(places);
		for (const creek of creeks) {
			creek.slice(0, -1).forEach((point, k) => {
				const own = places.get(point);
				const before = places.get(creek[Math.max(0, k - 1)] ?? point);
				const after = places.get(creek[k + 1] ?? point);
				if (!own || !before || !after) return;
				const ease = (axis: 'x' | 'y') =>
					(before[axis] + OWN_WEIGHT * own[axis] + after[axis]) / (OWN_WEIGHT + 2);
				eased.set(point, { x: ease('x'), y: ease('y') });
			});
		}
		places = eased;
	}
	return places;
}

/** Laid on the ground: its bed as deep as its width calls for, its level never rising along it. */
function laid(
	{ points, halves }: Line,
	{ generator, metersPerMm }: MarshInput,
	ground: MarshReader,
	still: boolean,
): Watercourse {
	const widestM = generator.widestMm * metersPerMm;
	const beds = Float64Array.from(halves, (halfM) =>
		Math.min(generator.depthM, generator.depthM * Math.sqrt((halfM * 2) / widestM)),
	);
	const levels = new Float64Array(halves.length);
	let level = Number.POSITIVE_INFINITY;
	for (let k = 0; k < levels.length; k++) {
		const heightM = ground.heightAt(points[k * 2] ?? 0, points[k * 2 + 1] ?? 0);
		level = Math.min(level, Math.max(0, heightM - (beds[k] ?? 0)));
		levels[k] = level;
	}
	if (still) levels.fill(level);
	return {
		course: Float64Array.from(points),
		halves: Float64Array.from(halves),
		levels,
		beds,
		drops: new Float64Array(halves.length),
		marsh: true,
	};
}

/** Every creek and pond of the marshes, given the rivers that run through them. */
export function marshWater(input: MarshInput, cache: MarshCache): readonly Watercourse[] {
	if (![...input.ground.tiles.values()].some(({ marsh }) => marsh !== undefined)) {
		cache.held = new Map();
		return [];
	}
	const { generator, frame, metersPerMm, runOut } = input;
	const { marsh } = generator;
	const ground = groundReader(input.ground);
	const inMarsh = (x: number, y: number) => ground.marshAt(x, y) >= WITHIN;
	const lattice = new Lattice(input);
	const points = pointsIn(input.ground, lattice, ground, inMarsh);
	findMouths(points, lattice, input.courses, marsh.besideRiver * lattice.spacingM, inMarsh);
	const creeks = creeksAmong(drained(points, lattice, input, inMarsh), marsh.creekPoints);
	const places = easedAlong(creeks);

	const swingSeed = hashString('marsh/swing', frame.seed);
	const swung = (x: number, y: number, z: number, { mm, wavelengthMm }: typeof marsh.swing) => {
		const wavelengthM = wavelengthMm * metersPerMm;
		return mm * metersPerMm * noise3(x / wavelengthM, y / wavelengthM, z, swingSeed);
	};
	/**
	 * A swing of the whole plane, so creeks that meet at a point still meet there: wide bends
	 * with finer ones on them, dying away toward the marsh's edge, which no creek is swung past.
	 */
	const swing = ({ x, y }: Place, share = 1): Place => {
		const free = share * smoothstep((ground.marshAt(x, y) - WITHIN) / (1 - WITHIN));
		const along = (z: number) =>
			free * (swung(x, y, z, marsh.swing) + swung(x, y, z + SWING_Z.finer, marsh.finerSwing));
		return { x: x + along(SWING_Z.x), y: y + along(SWING_Z.y) };
	};
	/** Half the width of a creek with this many points' water in it. */
	const halfOf = (gathered: number) => {
		const more = Math.sqrt(Math.max(0, gathered - marsh.creekPoints));
		return (
			Math.min(marsh.widestMm, marsh.creekMm + marsh.widthOfRootPoints * more) * metersPerMm * HALF
		);
	};
	const creekLine = (creek: readonly Point[]): Line => {
		const line: Line = { points: [], halves: [] };
		const end = creek.at(-1);
		const last = creek.length - 2;
		const stops = creek.map((point) => places.get(point) ?? point);
		const stop = (k: number) => stops[Math.min(stops.length - 1, Math.max(0, k))] ?? NOWHERE;
		/** Where it runs, part of the way from one stop to the next: at a stop, the stop itself to the last bit, where another creek may meet it. */
		const along = (k: number, t: number): Place => {
			const [before, from, to, after] = [stop(k - 1), stop(k), stop(k + 1), stop(k + 2)];
			if (t >= 1) return to;
			return {
				x: through(before.x, from.x, to.x, after.x, t),
				y: through(before.y, from.y, to.y, after.y, t),
			};
		};
		// No creek is wider than the river its water comes to, nor than the creek it runs into.
		let out = end;
		while (out?.down) out = out.down;
		const mostM = out?.mouth
			? Math.max(halfOf(0), out.mouth.halfM * marsh.ofRiver)
			: Number.POSITIVE_INFINITY;
		for (let k = 0; k <= last; k++) {
			const own = creek[k]?.gathered ?? 0;
			const from = k === 0 ? marsh.headMm * metersPerMm * HALF : halfOf(own);
			// Where it runs into other water it is as wide as what it brings there.
			const to = halfOf(k === last ? own : (creek[k + 1]?.gathered ?? 0));
			for (let piece = k === 0 ? 0 : 1; piece <= CREEK_PIECES; piece++) {
				const t = piece / CREEK_PIECES;
				// Into a river it runs as it lies: the river has bends of its own.
				const share = k === last && end?.mouth ? 1 - t : 1;
				const { x, y } = swing(along(k, t), share);
				line.points.push(x, y);
				line.halves.push(Math.min(mostM, from + (to - from) * t));
			}
		}
		if (end?.wet) {
			const halfM = line.halves.at(-1) ?? 0;
			runOut(line.points, halfM);
			while (line.halves.length < line.points.length / 2) line.halves.push(halfM);
		}
		return line;
	};

	const pondSeed = hashString('marsh/ponds', frame.seed);
	const lieM = marsh.pondLieMm * metersPerMm;
	const patchM = marsh.pondPatchMm * metersPerMm;
	/** A pond about a place, or nothing where it would not lie wholly in the marsh. */
	const pondLine = ({ i, j }: Point, middle: Place, mostMm: number): Line | undefined => {
		const drawn = (salt: number) => lattice.draw(i, j, salt);
		const size = drawn(SALT.size);
		// Most ponds are small.
		const widthMm = marsh.smallestPondMm + (marsh.pondMm - marsh.smallestPondMm) * size * size;
		const [cos, sin] = cosSin(
			POND.lieRad * noise3(middle.x / lieM, middle.y / lieM, LIE_Z, pondSeed) +
				POND.strayRad * (2 * drawn(SALT.stray) - 1),
		);
		type Basin = Place & { halfM: number };
		const beside = (basin: Basin, side: number, salt: number): Basin => {
			const between = (least: number, most: number, n: number) =>
				least + (most - least) * drawn(salt + n);
			const [turnCos, turnSin] = cosSin(between(-POND.turnRad, POND.turnRad, 0));
			const offM = side * basin.halfM * between(POND.leastOff, POND.mostOff, 2);
			return {
				x: basin.x + (cos * turnCos - sin * turnSin) * offM,
				y: basin.y + (sin * turnCos + cos * turnSin) * offM,
				halfM: basin.halfM * between(POND.leastWide, POND.mostWide, 1),
			};
		};
		const own: Basin = { ...middle, halfM: Math.min(mostMm, widthMm) * metersPerMm * HALF };
		const after = beside(own, 1, SALT.after);
		const basins = [beside(own, -1, SALT.before), own, after];
		if (drawn(SALT.fourth) < POND.fourthShare) basins.push(beside(after, 1, SALT.beyond));
		if (!basins.every(({ x, y }) => inMarsh(x, y))) return undefined;
		return {
			points: basins.flatMap(({ x, y }) => [x, y]),
			halves: basins.map(({ halfM }) => halfM),
		};
	};

	const kept = new Map<string, Watercourse>();
	const water: Watercourse[] = [];
	const keep = (line: Line | undefined, still: boolean) => {
		if (!line) return;
		const made = laid(line, input, ground, still);
		const print = new Fingerprint();
		for (const values of [made.course, made.halves, made.levels]) {
			print.add(values.length);
			for (const value of values) print.addNumber(value);
		}
		const digest = print.digest();
		const same = cache.held.get(digest) ?? made;
		kept.set(digest, same);
		water.push(same);
	};
	for (const creek of creeks) keep(creekLine(creek), false);
	for (const [head] of creeks) {
		const place = head && places.get(head);
		if (!place || lattice.draw(head.i, head.j, SALT.headPond) >= marsh.headPondShare) continue;
		keep(pondLine(head, swing(place), marsh.headPondMm), true);
	}
	for (const point of points.values()) {
		if (point.wet || point.mouth || places.has(point)) continue;
		// Ponds lie many together in some parts of a marsh and few in others.
		const many =
			1 + marsh.pondPatchiness * noise3(point.x / patchM, point.y / patchM, PATCH_Z, pondSeed);
		if (lattice.draw(point.i, point.j, SALT.pond) >= marsh.pondShare * many) continue;
		keep(pondLine(point, point, marsh.pondMm), true);
	}
	cache.held = kept;
	return water;
}
