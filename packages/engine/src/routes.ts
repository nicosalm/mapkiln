// Routes (DATA_MODEL §4.3, §6 step 5): ways people draw from one place to another. A route is
// kept as the rough stroke it was drawn with. The way on the map is found on every derive: the
// easiest between the stroke's ends that keeps within reach of the stroke, on the ground as
// the rivers carved it. It winds to keep its climbs gentle, takes the lowest pass through
// high ground, crosses a watercourse where a crossing costs least, and runs over a lake or
// the sea only where there is no land to keep to. Its bends are wide, and on level ground away
// from water it wanders a little, as a road does.
//
// The way is searched through a lattice of points anchored to the world, so a way changes
// only when the ground under its reach does. What a stretch costs is a whole number of
// meters, so sums of them are exact in any order, and ties go to the point that comes first:
// every browser finds the same way. The wander is anchored to the world too. Only + - * / and
// sqrt are used, and noise built from them.
import type { RoutingProfile, SeawayProfile } from '@map/packs';
import type { Bounds } from '@map/scene';
import { noise3 } from '@map/shared';
import { Cheapest } from './cheapest';
import { wetOf } from './course-water';
import { distance, squaredFromStretch } from './geometry';
import { smoothstep } from './math';
import { type SeaRead, seaCurve } from './seaway';
import type { GroundReader } from './terrain/heightfield';
import type { Watercourse } from './terrain/watercourses';

/** Where a way crosses a watercourse. */
export interface Crossing {
	x: number;
	y: number;
	/** How wide the water is where it is crossed. */
	widthM: number;
	/** How far along the way it lies, over the ground. */
	alongM: number;
}

/** The ground a way is found over. */
export interface WayGround extends GroundReader {
	/** How densely ground cover stands at a point, 0 to 1; none anywhere without it. */
	coverAt?(x: number, y: number): number;
}

/** A way as found: the line it takes over the ground, and what it crosses. */
export interface Way {
	/** x, y pairs in world meters, from one end to the other. */
	points: Float64Array;
	/** For each point but the last, 1 where the stretch from it to the next runs over a lake or the sea. */
	afloat: Uint8Array;
	/** The watercourses it crosses, in the order it comes to them. */
	crossings: Crossing[];
}

/** How far along a way each of its points lies, over the ground. */
export function alongOf({ points }: Pick<Way, 'points'>): Float64Array {
	const alongM = new Float64Array(points.length / 2);
	for (let k = 1; k < alongM.length; k++) {
		alongM[k] =
			(alongM[k - 1] ?? 0) +
			distance(
				(points[k * 2] ?? 0) - (points[k * 2 - 2] ?? 0),
				(points[k * 2 + 1] ?? 0) - (points[k * 2 - 1] ?? 0),
			);
	}
	return alongM;
}

/** What a way is found by, beside its profile: lengths in world meters at the map's scale. */
export interface WayView {
	/** The spacing of the points a way is searched through. */
	stepM: number;
	/** A way has at least this far to either side of its stroke to find itself in. */
	leastCorridorM: number;
	/** A stretch is drawn straight where that costs no more than this share of its length above the stretch as found. */
	straightenWithin: number;
	/** A corner is rounded from this far before it to this far after. */
	roundM: number;
	/** A rounded corner is drawn through this many points. */
	roundPoints: number;
	/** A rounded corner may leave the stroke's reach by this much. */
	roundPastM: number;
	/** A way is eased over this far to either side of each of its points. */
	easeM: number;
	/** Water narrower than this may be crossed anywhere. */
	brookM: number;
	/**
	 * How far a way wanders aside where the ground leaves it free, how long its longest bend is,
	 * and how many sizes of bend it has, each half as long and half as far as the last.
	 */
	wanderM: number;
	wanderWavelengthM: number;
	wanderBends: number;
	/** What the wander is anchored to the world by. */
	wanderSeed: number;
	/** The spacing of the ground's cells: what its distance from the shore is counted in. */
	cellM: number;
	/** What a watercourse's crossing costs as level road: the profile's length on paper, at the map's scale. */
	metersPerMm: number;
	/** The world's bounds: no way is searched beyond them. */
	extent: Bounds;
}

export const ROUTES = {
	/** A corner that turns the way by less than this (the sine of the turn) is left as it is. */
	leastTurn: 0.02,
	/** A straight stretch is costed in pieces this share of the lattice's spacing long. */
	pieceOfStep: 0.5,
	/** A stretch drawn straight may cost this many meters more than the stretch as found: what rounding costs to whole meters can add. */
	straightenSlackM: 2,
	/** A stroke is thinned to within this share of the lattice's spacing of the line as drawn. */
	thinOfStep: 0.5,
	/**
	 * A corner's curve is tried this many times, half as large each time: down to under a tenth
	 * of a millimeter on paper, so a bend pressed against the edge of its reach is still eased.
	 */
	roundAttempts: 6,
	/** A way eases into its wander over this share of its longest bend's length. */
	wanderEaseOfWavelength: 0.6,
	/** How far a swing would climb is read at this many points along it. */
	wanderRiseSamples: 4,
	/** A wandering way keeps this many of the lattice's spacings clear of water. */
	wanderClearOfStep: 1,
	/** A point swings freely where the swing climbs less than this share of what its profile finds easy, and not at all from one more share up. */
	wanderFreeOfEasy: 0.5,
	/** A way is eased again this many times at most, held wherever the last easing took it into water. */
	easeAttempts: 8,
	/** An eased way's points lie at least this share of the lattice's spacing apart: nearer, a line's joins show as seams. */
	leastSpacingOfStep: 0.2,
	/** An eased way crosses water at most this many times as wide as where it was found to cross. */
	easedWidthMost: 1.25,
	/** A way is swung again this many times at most, held wherever the last swing met water. */
	wanderAttempts: 8,
	/** A stroke pulled aside to a point is drawn there from this many times as far off along it, on either side. */
	pullSlope: 3,
} as const;

/** The depths in the noise the wander reads, one for each axis of the world. */
const WANDER_Z_X = 11.3;
const WANDER_Z_Y = 37.9;
/** The shared noise lies within this of zero. */
const NOISE_MOST = 1;
const HALF = 0.5;

const SQRT2 = Math.SQRT2;
/**
 * The steps from a lattice point to its neighbors: east, south, south-east and south-west,
 * then each of those the other way. A stretch between two points is kept once, under the
 * first four, at the point it leaves by one of them.
 */
const STEPS = [
	[1, 0],
	[0, 1],
	[1, 1],
	[-1, 1],
	[-1, 0],
	[0, -1],
	[-1, -1],
	[1, -1],
] as const;
const KEPT_STEPS = 4;
const UNKNOWN = 0;
const LAND = 1;
const WATER = 2;
const WITHIN = 1;
const BEYOND = 2;
const NO_COURSES: readonly Watercourse[] = [];

/** Whether the stretch from p to q crosses the stretch from a to b. A touch counts on one side only, so a crossing is never counted twice. */
function crosses(
	px: number,
	py: number,
	qx: number,
	qy: number,
	ax: number,
	ay: number,
	bx: number,
	by: number,
): boolean {
	const p = (bx - ax) * (py - ay) - (by - ay) * (px - ax) >= 0;
	const q = (bx - ax) * (qy - ay) - (by - ay) * (qx - ax) >= 0;
	if (p === q) return false;
	const a = (qx - px) * (ay - py) - (qy - py) * (ax - px) >= 0;
	const b = (qx - px) * (by - py) - (qy - py) * (bx - px) >= 0;
	return a !== b;
}

/** The part of the lattice a way is searched in: every point within reach of its stroke lies in it. */
class Region {
	readonly i0: number;
	readonly j0: number;
	readonly w: number;
	readonly h: number;

	constructor(
		stroke: Float64Array,
		reachM: number,
		readonly stepM: number,
		extent: Bounds,
	) {
		let minX = Number.POSITIVE_INFINITY;
		let minY = Number.POSITIVE_INFINITY;
		let maxX = Number.NEGATIVE_INFINITY;
		let maxY = Number.NEGATIVE_INFINITY;
		for (let k = 0; k + 1 < stroke.length; k += 2) {
			minX = Math.min(minX, stroke[k] ?? 0);
			maxX = Math.max(maxX, stroke[k] ?? 0);
			minY = Math.min(minY, stroke[k + 1] ?? 0);
			maxY = Math.max(maxY, stroke[k + 1] ?? 0);
		}
		this.i0 = Math.floor(Math.max(extent.minX, minX - reachM) / stepM) - 1;
		this.j0 = Math.floor(Math.max(extent.minY, minY - reachM) / stepM) - 1;
		// A stroke that lies beyond the world has no part of the lattice: nothing is searched.
		this.w = Math.max(0, Math.ceil(Math.min(extent.maxX, maxX + reachM) / stepM) + 1 - this.i0 + 1);
		this.h = Math.max(0, Math.ceil(Math.min(extent.maxY, maxY + reachM) / stepM) + 1 - this.j0 + 1);
	}

	get size(): number {
		return this.w * this.h;
	}

	index(i: number, j: number): number {
		return (j - this.j0) * this.w + (i - this.i0);
	}

	holds(i: number, j: number): boolean {
		return i >= this.i0 && j >= this.j0 && i < this.i0 + this.w && j < this.j0 + this.h;
	}
}

/** The stretches of watercourse that carry water in a part of the world, sorted into the squares of a lattice. */
class Waters {
	readonly ax: number[] = [];
	readonly ay: number[] = [];
	readonly bx: number[] = [];
	readonly by: number[] = [];
	/** The water's width along each stretch: the wider of its two ends. */
	readonly width: number[] = [];
	/** The widest water of any stretch. */
	widestM = 0;
	/** The stretches that reach into each square, by the square's number. */
	readonly inSquare = new Map<number, number[]>();

	constructor(
		courses: readonly Watercourse[],
		private readonly region: Region,
	) {
		const { stepM } = region;
		const west = region.i0 * stepM;
		const north = region.j0 * stepM;
		const east = (region.i0 + region.w) * stepM;
		const south = (region.j0 + region.h) * stepM;
		for (const course of courses) {
			const wet = wetOf(course);
			if (!wet) continue;
			const { bounds } = wet;
			if (bounds.maxX < west || bounds.minX > east || bounds.maxY < north || bounds.minY > south)
				continue;
			const { course: points, halves } = course;
			for (let k = wet.from; k < wet.to; k++) {
				const ax = points[k * 2] ?? 0;
				const ay = points[k * 2 + 1] ?? 0;
				const bx = points[k * 2 + 2] ?? 0;
				const by = points[k * 2 + 3] ?? 0;
				const half = Math.max(halves[k] ?? 0, halves[k + 1] ?? 0);
				if (!(half > 0)) continue;
				// A stretch is listed in the squares it reaches and in those round them: one that
				// runs along a line of the lattice, or ends on a point of it, touches squares its
				// bounds do not reach into.
				const fromI = Math.max(region.i0, Math.floor(Math.min(ax, bx) / stepM) - 1);
				const toI = Math.min(region.i0 + region.w - 1, Math.floor(Math.max(ax, bx) / stepM) + 1);
				const fromJ = Math.max(region.j0, Math.floor(Math.min(ay, by) / stepM) - 1);
				const toJ = Math.min(region.j0 + region.h - 1, Math.floor(Math.max(ay, by) / stepM) + 1);
				if (fromI > toI || fromJ > toJ) continue;
				const stretch = this.ax.length;
				this.ax.push(ax);
				this.ay.push(ay);
				this.bx.push(bx);
				this.by.push(by);
				this.width.push(half * 2);
				this.widestM = Math.max(this.widestM, half * 2);
				for (let j = fromJ; j <= toJ; j++) {
					for (let i = fromI; i <= toI; i++) {
						const square = region.index(i, j);
						const listed = this.inSquare.get(square);
						if (listed) listed.push(stretch);
						else this.inSquare.set(square, [stretch]);
					}
				}
			}
		}
	}

	/** Whether the water of any stretch lies within a distance of a point: its bank, where it is wide. */
	near(x: number, y: number, withinM: number): boolean {
		const { region } = this;
		const { stepM } = region;
		const reachM = withinM + this.widestM * HALF;
		const fromI = Math.max(region.i0, Math.floor((x - reachM) / stepM));
		const toI = Math.min(region.i0 + region.w - 1, Math.floor((x + reachM) / stepM));
		const fromJ = Math.max(region.j0, Math.floor((y - reachM) / stepM));
		const toJ = Math.min(region.j0 + region.h - 1, Math.floor((y + reachM) / stepM));
		for (let j = fromJ; j <= toJ; j++) {
			for (let i = fromI; i <= toI; i++) {
				for (const stretch of this.inSquare.get(region.index(i, j)) ?? []) {
					const away = squaredFromStretch(
						x,
						y,
						this.ax[stretch] ?? 0,
						this.ay[stretch] ?? 0,
						this.bx[stretch] ?? 0,
						this.by[stretch] ?? 0,
					);
					const bankM = withinM + (this.width[stretch] ?? 0) * HALF;
					if (away <= bankM * bankM) return true;
				}
			}
		}
		return false;
	}

	/**
	 * The water a straight stretch from p to q crosses: the number of each stretch of
	 * watercourse it crosses, added to `into` in no order. Every square its bounds reach is
	 * looked in, so it is asked for short stretches.
	 */
	crossedBy(px: number, py: number, qx: number, qy: number, into: number[]): number[] {
		const { region } = this;
		const { stepM } = region;
		const fromI = Math.max(region.i0, Math.floor(Math.min(px, qx) / stepM));
		const toI = Math.min(region.i0 + region.w - 1, Math.floor(Math.max(px, qx) / stepM));
		const fromJ = Math.max(region.j0, Math.floor(Math.min(py, qy) / stepM));
		const toJ = Math.min(region.j0 + region.h - 1, Math.floor(Math.max(py, qy) / stepM));
		for (let j = fromJ; j <= toJ; j++) {
			for (let i = fromI; i <= toI; i++) {
				for (const stretch of this.inSquare.get(region.index(i, j)) ?? []) {
					if (into.includes(stretch)) continue;
					if (
						crosses(
							px,
							py,
							qx,
							qy,
							this.ax[stretch] ?? 0,
							this.ay[stretch] ?? 0,
							this.bx[stretch] ?? 0,
							this.by[stretch] ?? 0,
						)
					)
						into.push(stretch);
				}
			}
		}
		return into;
	}
}

/** How far a point lies from the nearest point of a stroke, squared. */
function squaredFromStroke(stroke: Float64Array, x: number, y: number): number {
	let nearest = Number.POSITIVE_INFINITY;
	for (let k = 0; k + 3 < stroke.length; k += 2) {
		nearest = Math.min(
			nearest,
			squaredFromStretch(
				x,
				y,
				stroke[k] ?? 0,
				stroke[k + 1] ?? 0,
				stroke[k + 2] ?? 0,
				stroke[k + 3] ?? 0,
			),
		);
	}
	return nearest;
}

/**
 * A stroke that reaches each point its way must pass (D10): out to each from the stroke's
 * nearest point and back, so the room the way has takes the point in, however far from the
 * stroke it was dragged.
 */
export function reachingVias(stroke: Float64Array, vias: Float64Array): Float64Array {
	const count = stroke.length / 2;
	if (vias.length < 2 || count < 2) return stroke;
	const spurs: { stretch: number; t: number; x: number; y: number; vx: number; vy: number }[] = [];
	for (let v = 0; v + 1 < vias.length; v += 2) {
		const vx = vias[v] ?? 0;
		const vy = vias[v + 1] ?? 0;
		let nearest = { stretch: 0, t: 0, away: Number.POSITIVE_INFINITY, x: 0, y: 0 };
		for (let k = 0; k + 1 < count; k++) {
			const ax = stroke[k * 2] ?? 0;
			const ay = stroke[k * 2 + 1] ?? 0;
			const alongX = (stroke[k * 2 + 2] ?? 0) - ax;
			const alongY = (stroke[k * 2 + 3] ?? 0) - ay;
			const lengthSquared = alongX * alongX + alongY * alongY;
			const t =
				lengthSquared > 0
					? Math.min(1, Math.max(0, ((vx - ax) * alongX + (vy - ay) * alongY) / lengthSquared))
					: 0;
			const x = ax + alongX * t;
			const y = ay + alongY * t;
			const away = (vx - x) * (vx - x) + (vy - y) * (vy - y);
			if (away < nearest.away) nearest = { stretch: k, t, away, x, y };
		}
		spurs.push({ stretch: nearest.stretch, t: nearest.t, x: nearest.x, y: nearest.y, vx, vy });
	}
	spurs.sort((a, b) => a.stretch - b.stretch || a.t - b.t);
	const out: number[] = [];
	let next = 0;
	for (let k = 0; k < count; k++) {
		out.push(stroke[k * 2] ?? 0, stroke[k * 2 + 1] ?? 0);
		for (; next < spurs.length && spurs[next]?.stretch === k; next++) {
			const { x, y, vx, vy } = spurs[next] as (typeof spurs)[number];
			out.push(x, y, vx, vy, x, y);
		}
	}
	return Float64Array.from(out);
}

/**
 * A stroke drawn over to each point its way must pass, as a line is pulled aside at one point:
 * from as far to either side of where it was as makes a gentle slope of it. Elsewhere it is the
 * stroke it was.
 */
export function pulledTo(stroke: Float64Array, vias: Float64Array): Float64Array {
	const count = stroke.length / 2;
	if (vias.length < 2 || count < 2) return stroke;
	const along = alongOf({ points: stroke });
	const lastM = along[count - 1] ?? 0;
	const pulls: { at: number; from: number; to: number; x: number; y: number }[] = [];
	for (let v = 0; v + 1 < vias.length; v += 2) {
		const x = vias[v] ?? 0;
		const y = vias[v + 1] ?? 0;
		let at = 0;
		let nearest = Number.POSITIVE_INFINITY;
		for (let k = 0; k + 1 < count; k++) {
			const ax = stroke[k * 2] ?? 0;
			const ay = stroke[k * 2 + 1] ?? 0;
			const alongX = (stroke[k * 2 + 2] ?? 0) - ax;
			const alongY = (stroke[k * 2 + 3] ?? 0) - ay;
			const length = (along[k + 1] ?? 0) - (along[k] ?? 0);
			const t = length > 0 ? ((x - ax) * alongX + (y - ay) * alongY) / (length * length) : 0;
			const on = Math.min(1, Math.max(0, t));
			const away = distance(x - ax - alongX * on, y - ay - alongY * on);
			if (away >= nearest) continue;
			nearest = away;
			at = (along[k] ?? 0) + length * on;
		}
		const slope = nearest * ROUTES.pullSlope;
		pulls.push({ at, from: at - slope, to: at + slope, x, y });
	}
	pulls.sort((a, b) => a.at - b.at);
	const out: number[] = [];
	let next = 0;
	for (let k = 0; k < count; k++) {
		const here = along[k] ?? 0;
		for (; next < pulls.length && (pulls[next]?.at ?? 0) <= here; next++) {
			out.push(pulls[next]?.x ?? 0, pulls[next]?.y ?? 0);
		}
		const end = here === 0 || here === lastM;
		if (!end && pulls.some(({ from, to }) => here > from && here < to)) continue;
		out.push(stroke[k * 2] ?? 0, stroke[k * 2 + 1] ?? 0);
	}
	return Float64Array.from(out);
}

/**
 * A stroke with the points it can do without left out: every point left out lies within
 * `withinM` of the line through the points kept, and its ends are kept. A stroke drawn by
 * hand has hundreds, and every point of the lattice is measured against each stretch of it.
 */
export function thinnedStroke(stroke: Float64Array, withinM: number): Float64Array {
	const count = stroke.length / 2;
	if (count <= 2) return stroke;
	const keep = new Uint8Array(count);
	keep[0] = 1;
	keep[count - 1] = 1;
	const spans: [number, number][] = [[0, count - 1]];
	while (spans.length > 0) {
		const [from, to] = spans.pop() ?? [0, 0];
		const ax = stroke[from * 2] ?? 0;
		const ay = stroke[from * 2 + 1] ?? 0;
		const alongX = (stroke[to * 2] ?? 0) - ax;
		const alongY = (stroke[to * 2 + 1] ?? 0) - ay;
		const lengthSquared = alongX * alongX + alongY * alongY;
		let farthest = -1;
		let most = withinM * withinM;
		for (let k = from + 1; k < to; k++) {
			const x = (stroke[k * 2] ?? 0) - ax;
			const y = (stroke[k * 2 + 1] ?? 0) - ay;
			const t =
				lengthSquared > 0 ? Math.min(1, Math.max(0, (x * alongX + y * alongY) / lengthSquared)) : 0;
			const dx = x - alongX * t;
			const dy = y - alongY * t;
			const away = dx * dx + dy * dy;
			if (away > most) {
				most = away;
				farthest = k;
			}
		}
		if (farthest < 0) continue;
		keep[farthest] = 1;
		spans.push([from, farthest], [farthest, to]);
	}
	const kept: number[] = [];
	for (let k = 0; k < count; k++) {
		if (keep[k]) kept.push(stroke[k * 2] ?? 0, stroke[k * 2 + 1] ?? 0);
	}
	return Float64Array.from(kept);
}

/** What a stretch of a way costs, in meters of level road, with what of it is owed to water. */
interface Stretch {
	cost: number;
	/** What crossing the watercourses on it costs: part of `cost`. */
	bridges: number;
	/** How much of its length runs off the way's element. */
	offM: number;
}

/** Everything a search reads of the world, each point of the lattice read once. */
class Country {
	readonly region: Region;
	readonly waters: Waters;
	readonly #reachSquared: number;
	readonly #heights: Float64Array;
	readonly #ground: Uint8Array;
	readonly #cover: Float32Array;
	readonly #within: Uint8Array;
	/** The widest water each kept stretch of the lattice crosses; none where it crosses none. */
	readonly #crossed: Float32Array;
	readonly bridgeM: number;
	/** The ground a way is off its element on: water for a road, land for a sea lane. */
	readonly #offIt: number;
	/** How far from the shore a sea lane finds open water, in the ground's cells. */
	readonly #clearCells: number;

	constructor(
		readonly stroke: Float64Array,
		readonly reachM: number,
		readonly ground: WayGround,
		courses: readonly Watercourse[],
		readonly profile: RoutingProfile,
		readonly view: WayView,
		/** The line a sea lane keeps to where nothing turns it aside: the stroke, drawn over to the points it must pass. */
		readonly sweep: Float64Array = stroke,
	) {
		// The wander looks for water a little beyond the reach of the stroke.
		this.region = new Region(stroke, reachM + wanderReachM(view), view.stepM, view.extent);
		this.waters = new Waters(courses, this.region);
		this.#reachSquared = reachM * reachM;
		const { size } = this.region;
		this.#heights = new Float64Array(size);
		this.#ground = new Uint8Array(size);
		this.#cover = new Float32Array(size);
		this.#within = new Uint8Array(size);
		this.#crossed = new Float32Array(size * KEPT_STEPS);
		this.bridgeM = profile.over === 'land' ? profile.bridgeMm * view.metersPerMm : 0;
		this.#offIt = profile.over === 'land' ? WATER : LAND;
		this.#clearCells =
			profile.over === 'water' ? (profile.clearMm * view.metersPerMm) / view.cellM : 0;
		this.#markCrossings();
	}

	/** Which stretches of the lattice a watercourse crosses: each is tried against the stretches of water in the squares it borders. */
	#markCrossings(): void {
		const { region, waters } = this;
		const { stepM } = region;
		const mark = (i: number, j: number, step: number, width: number) => {
			if (!region.holds(i, j)) return;
			const at = region.index(i, j) * KEPT_STEPS + step;
			this.#crossed[at] = Math.max(this.#crossed[at] ?? 0, width);
		};
		for (const [square, stretches] of waters.inSquare) {
			const i = region.i0 + (square % region.w);
			const j = region.j0 + Math.floor(square / region.w);
			const west = i * stepM;
			const north = j * stepM;
			const east = west + stepM;
			const south = north + stepM;
			for (const stretch of stretches) {
				const ax = waters.ax[stretch] ?? 0;
				const ay = waters.ay[stretch] ?? 0;
				const bx = waters.bx[stretch] ?? 0;
				const by = waters.by[stretch] ?? 0;
				const width = waters.width[stretch] ?? 0;
				// The square's north and west sides, its two diagonals, and its south and east sides,
				// which are the north and west of the squares beyond them.
				if (crosses(west, north, east, north, ax, ay, bx, by)) mark(i, j, 0, width);
				if (crosses(west, north, west, south, ax, ay, bx, by)) mark(i, j, 1, width);
				if (crosses(west, north, east, south, ax, ay, bx, by)) mark(i, j, 2, width);
				if (crosses(east, north, west, south, ax, ay, bx, by)) mark(i + 1, j, 3, width);
				if (crosses(west, south, east, south, ax, ay, bx, by)) mark(i, j + 1, 0, width);
				if (crosses(east, north, east, south, ax, ay, bx, by)) mark(i + 1, j, 1, width);
			}
		}
	}

	/** Whether a point lies beyond the stroke's reach. */
	beyondReach(x: number, y: number): boolean {
		return squaredFromStroke(this.stroke, x, y) > this.#reachSquared;
	}

	/** Whether a lattice point lies within the stroke's reach, and in the world. */
	reaches(point: number, x: number, y: number): boolean {
		let known = this.#within[point] ?? UNKNOWN;
		if (known === UNKNOWN) {
			const { extent } = this.view;
			const inWorld = x >= extent.minX && x <= extent.maxX && y >= extent.minY && y <= extent.maxY;
			known =
				inWorld && squaredFromStroke(this.stroke, x, y) <= this.#reachSquared ? WITHIN : BEYOND;
			this.#within[point] = known;
		}
		return known === WITHIN;
	}

	#read(point: number, x: number, y: number): number {
		let known = this.#ground[point] ?? UNKNOWN;
		if (known === UNKNOWN) {
			known = this.ground.inlandAt(x, y) < 0 ? WATER : LAND;
			this.#ground[point] = known;
			this.#heights[point] = known === LAND ? this.ground.heightAt(x, y) : 0;
			this.#cover[point] = this.#hindranceAt(x, y);
		}
		return known;
	}

	/** Whether a point is off the way's element: on water for a road, ashore for a sea lane. */
	offElement(x: number, y: number): boolean {
		return this.ground.inlandAt(x, y) < 0 === (this.#offIt === WATER);
	}

	/** How far a point lies inside the way's element, in the ground's cells: less than nothing off it. */
	withinElement(x: number, y: number): number {
		const inland = this.ground.inlandAt(x, y);
		return this.#offIt === WATER ? inland : -inland;
	}

	/**
	 * What hinders a way at a point: over land, how dense the cover is, 0 to 1. Over water, all it costs
	 * there beyond its length, in times that length: the shore near by, the stroke left behind, and
	 * land where the way is ashore.
	 */
	#hindranceAt(x: number, y: number): number {
		const { profile } = this;
		if (profile.over === 'land') return this.ground.coverAt?.(x, y) ?? 0;
		const { sweep } = this;
		const inland = this.ground.inlandAt(x, y);
		if (inland >= 0) return (this.nearHarbor(x, y) ? profile.harborCost : profile.landCost) - 1;
		return (
			profile.shoreCost * (1 - smoothstep(-inland / this.#clearCells)) +
			(profile.strayCost * Math.sqrt(squaredFromStroke(sweep, x, y))) / this.reachM
		);
	}

	/** How far a point lies out from the shore, in meters: less than nothing ashore. */
	offshoreM(x: number, y: number): number {
		return -this.ground.inlandAt(x, y) * this.view.cellM;
	}

	/** Whether a point lies near an end of the stroke, where a sea lane may cross land to its harbor. */
	nearHarbor(x: number, y: number): boolean {
		const { profile, stroke, view } = this;
		if (profile.over === 'land') return false;
		const harborM = profile.harborMm * view.metersPerMm;
		const fromEnd = (at: number) => distance(x - (stroke[at] ?? 0), y - (stroke[at + 1] ?? 0));
		return fromEnd(0) < harborM || fromEnd(stroke.length - 2) < harborM;
	}

	/** Whether a point lies beyond the ground read for the way: its stroke's reach, and as far past it as its line may go. */
	unread(x: number, y: number): boolean {
		const mostM = this.reachM + this.view.roundPastM;
		return squaredFromStroke(this.stroke, x, y) > mostM * mostM;
	}

	/**
	 * What a stretch of level length between two points of the ground costs, before any water it
	 * crosses: by how it climbs, and by what hinders it.
	 */
	overGround(length: number, fromM: number, toM: number, off: boolean, hindrance: number): number {
		const { profile } = this;
		if (profile.over === 'water') return length * (1 + hindrance);
		const { easyGrade, steepestCost, waterCost, coverCost } = profile;
		if (off) return length * waterCost;
		const grade = Math.abs(toM - fromM) / length / easyGrade;
		return length * Math.min(1 + grade * grade + coverCost * hindrance, steepestCost);
	}

	/** What crossing water this wide costs. */
	bridged(widthM: number): number {
		return this.profile.over === 'land' ? this.bridgeM + this.profile.bridgeOfWidth * widthM : 0;
	}

	/** What the last stretch asked for by `stepCost` owes to the water it crosses, and how far it runs off its element. */
	#bridges = 0;
	#offM = 0;

	/**
	 * What the stretch from a lattice point to its neighbor by one of the eight steps costs, in
	 * whole meters. The search asks this of every stretch it tries, so it makes nothing to be
	 * thrown away: what else there is to say of the stretch is left for `step` to give.
	 */
	stepCost(i: number, j: number, step: number): number {
		const { region } = this;
		const [di, dj] = STEPS[step] ?? [0, 0];
		const from = region.index(i, j);
		const to = region.index(i + di, j + dj);
		const { stepM } = region;
		const here = this.#read(from, i * stepM, j * stepM);
		const there = this.#read(to, (i + di) * stepM, (j + dj) * stepM);
		const length = di !== 0 && dj !== 0 ? stepM * SQRT2 : stepM;
		const off = here === this.#offIt || there === this.#offIt;
		const ground = this.overGround(
			length,
			this.#heights[from] ?? 0,
			this.#heights[to] ?? 0,
			off,
			((this.#cover[from] ?? 0) + (this.#cover[to] ?? 0)) * HALF,
		);
		// The stretch is kept where it leaves by one of the first four steps.
		const kept = step < KEPT_STEPS ? from * KEPT_STEPS + step : to * KEPT_STEPS + step - KEPT_STEPS;
		const width = this.#crossed[kept] ?? 0;
		this.#bridges = width > 0 ? this.bridged(width) : 0;
		this.#offM = off ? length : 0;
		return Math.round(ground + this.#bridges);
	}

	/** The stretch from a lattice point to its neighbor by one of the eight steps. */
	step(i: number, j: number, step: number): Stretch {
		const cost = this.stepCost(i, j, step);
		return { cost, bridges: this.#bridges, offM: this.#offM };
	}

	/**
	 * A straight stretch from a to b, and nothing where it leaves the stroke's reach by more than
	 * `pastM`: costed piece by piece as the lattice's stretches are, with the ground read along it.
	 */
	straight(ax: number, ay: number, bx: number, by: number, pastM = 0): Stretch | undefined {
		const most = this.reachM + pastM;
		const mostSquared = most * most;
		const length = distance(bx - ax, by - ay);
		if (!(length > 0)) return { cost: 0, bridges: 0, offM: 0 };
		const pieces = Math.max(1, Math.ceil(length / (this.region.stepM * ROUTES.pieceOfStep)));
		const piece = length / pieces;
		let ground = 0;
		let bridges = 0;
		let offM = 0;
		let fromX = ax;
		let fromY = ay;
		let fromM = this.ground.heightAt(ax, ay);
		let fromOff = this.offElement(ax, ay);
		const crossed: number[] = [];
		for (let k = 1; k <= pieces; k++) {
			const toX = ax + ((bx - ax) * k) / pieces;
			const toY = ay + ((by - ay) * k) / pieces;
			if (squaredFromStroke(this.stroke, toX, toY) > mostSquared) return undefined;
			const toM = this.ground.heightAt(toX, toY);
			const toOff = this.offElement(toX, toY);
			const off = fromOff || toOff;
			const hindrance =
				off && this.profile.over === 'land'
					? 0
					: this.#hindranceAt((fromX + toX) * HALF, (fromY + toY) * HALF);
			ground += this.overGround(piece, off ? 0 : fromM, off ? 0 : toM, off, hindrance);
			if (off) offM += piece;
			const before = crossed.length;
			this.waters.crossedBy(fromX, fromY, toX, toY, crossed);
			for (let c = before; c < crossed.length; c++) {
				bridges += this.bridged(this.waters.width[crossed[c] ?? 0] ?? 0);
			}
			fromX = toX;
			fromY = toY;
			fromM = toM;
			fromOff = toOff;
		}
		return { cost: ground + bridges, bridges, offM };
	}
}

/** The lattice points of the cheapest way from one to another, and the stretch to each from the one before. */
function cheapestPath(
	country: Country,
	start: [number, number],
	goal: [number, number],
): { path: [number, number][]; stretches: Stretch[] } | undefined {
	const { region } = country;
	const { stepM } = region;
	const cost = new Float64Array(region.size).fill(Number.POSITIVE_INFINITY);
	const cameBy = new Int8Array(region.size).fill(-1);
	const done = new Uint8Array(region.size);
	const open = new Cheapest();
	const [goalI, goalJ] = goal;
	const goalPoint = region.index(goalI, goalJ);
	// No way from a point to the goal costs less than the straightest run of steps between
	// them over level ground: each step costs at least its length, to the whole meter.
	const level = Math.round(stepM);
	const diagonal = Math.round(stepM * SQRT2);
	const atLeast = (i: number, j: number) => {
		const across = Math.abs(i - goalI);
		const down = Math.abs(j - goalJ);
		const both = Math.min(across, down);
		return both * diagonal + (Math.max(across, down) - both) * level;
	};
	const startPoint = region.index(start[0], start[1]);
	cost[startPoint] = 0;
	open.push(startPoint, atLeast(start[0], start[1]));
	while (open.size > 0) {
		const point = open.pop();
		if (done[point]) continue;
		done[point] = 1;
		if (point === goalPoint) break;
		const i = region.i0 + (point % region.w);
		const j = region.j0 + Math.floor(point / region.w);
		const soFar = cost[point] ?? 0;
		for (let step = 0; step < STEPS.length; step++) {
			const [di, dj] = STEPS[step] ?? [0, 0];
			const ni = i + di;
			const nj = j + dj;
			if (!region.holds(ni, nj)) continue;
			const next = region.index(ni, nj);
			if (done[next] || !country.reaches(next, ni * stepM, nj * stepM)) continue;
			const reached = soFar + country.stepCost(i, j, step);
			if (reached < (cost[next] ?? 0)) {
				cost[next] = reached;
				cameBy[next] = step;
				open.push(next, reached + atLeast(ni, nj));
			}
		}
	}
	if (!done[goalPoint]) return undefined;
	const path: [number, number][] = [];
	const stretches: Stretch[] = [];
	let i = goalI;
	let j = goalJ;
	for (;;) {
		path.push([i, j]);
		const step = cameBy[region.index(i, j)] ?? -1;
		if (step < 0) break;
		const [di, dj] = STEPS[step] ?? [0, 0];
		i -= di;
		j -= dj;
		stretches.push(country.step(i, j, step));
	}
	path.reverse();
	stretches.reverse();
	return { path, stretches };
}

/**
 * The cheapest way through each stop in turn, and where along it lies each stop between the
 * first and the last: none where a stop lies out of reach, or a leg finds no way.
 */
function cheapestThrough(
	country: Country,
	stops: readonly ([number, number] | undefined)[],
): { path: [number, number][]; stretches: Stretch[]; junctions: number[] } | undefined {
	const path: [number, number][] = [];
	const stretches: Stretch[] = [];
	const junctions: number[] = [];
	for (let leg = 0; leg + 1 < stops.length; leg++) {
		const from = stops[leg];
		const to = stops[leg + 1];
		const part = from && to ? cheapestPath(country, from, to) : undefined;
		if (!part) return undefined;
		// A leg after the first sets out from where the last arrived.
		path.push(...(leg === 0 ? part.path : part.path.slice(1)));
		stretches.push(...part.stretches);
		if (leg + 2 < stops.length) junctions.push(path.length - 1);
	}
	return { path, stretches, junctions };
}

/** For each point a way must pass, in order, the point of the way nearest it, each after the last. */
function nearestInOrder(
	xs: readonly number[],
	ys: readonly number[],
	vias: Float64Array,
): number[] {
	const nearest: number[] = [];
	let from = 0;
	for (let v = 0; v + 1 < vias.length; v += 2) {
		const vx = vias[v] ?? 0;
		const vy = vias[v + 1] ?? 0;
		let best = from;
		let least = Number.POSITIVE_INFINITY;
		for (let k = from; k < xs.length; k++) {
			const away = ((xs[k] ?? 0) - vx) ** 2 + ((ys[k] ?? 0) - vy) ** 2;
			if (away < least) {
				least = away;
				best = k;
			}
		}
		nearest.push(best);
		from = best;
	}
	return nearest;
}

/** The lattice point nearest a point of the world that lies within the stroke's reach. */
function nearestWithin(country: Country, x: number, y: number): [number, number] | undefined {
	const { region } = country;
	const { stepM } = region;
	const i = Math.round(x / stepM);
	const j = Math.round(y / stepM);
	let best: [number, number] | undefined;
	let least = Number.POSITIVE_INFINITY;
	for (let dj = -1; dj <= 1; dj++) {
		for (let di = -1; di <= 1; di++) {
			const ni = i + di;
			const nj = j + dj;
			if (!region.holds(ni, nj)) continue;
			if (!country.reaches(region.index(ni, nj), ni * stepM, nj * stepM)) continue;
			const away = (ni * stepM - x) * (ni * stepM - x) + (nj * stepM - y) * (nj * stepM - y);
			if (away < least) {
				least = away;
				best = [ni, nj];
			}
		}
	}
	return best;
}

/**
 * A way drawn as straight as it may be. From each point kept, the way runs straight to the
 * farthest point after it that a straight stretch reaches as well as the stretches between
 * do: crossing no more water, running no farther off its element, and costing no more over the ground
 * than a small share of its length. The lattice's zigzags go; every bend the ground asks for
 * stays, and so does every choice of where to cross.
 */
function straightened(
	country: Country,
	xs: number[],
	ys: number[],
	stretches: Stretch[],
	/** Points every stretch begins or ends at, in order: the way passes them, as drawn. */
	holds: readonly number[] = [],
): number[] {
	const { straightenWithin } = country.view;
	const cost = [0];
	const bridges = [0];
	const off = [0];
	for (const stretch of stretches) {
		cost.push((cost[cost.length - 1] ?? 0) + stretch.cost);
		bridges.push((bridges[bridges.length - 1] ?? 0) + stretch.bridges);
		off.push((off[off.length - 1] ?? 0) + stretch.offM);
	}
	const last = xs.length - 1;
	const reaches = (from: number, to: number) => {
		if (to === from + 1) return true;
		const ax = xs[from] ?? 0;
		const ay = ys[from] ?? 0;
		const bx = xs[to] ?? 0;
		const by = ys[to] ?? 0;
		const straight = country.straight(ax, ay, bx, by);
		if (!straight) return false;
		const found = {
			cost: (cost[to] ?? 0) - (cost[from] ?? 0),
			bridges: (bridges[to] ?? 0) - (bridges[from] ?? 0),
			offM: (off[to] ?? 0) - (off[from] ?? 0),
		};
		const { straightenSlackM } = ROUTES;
		return (
			straight.bridges <= found.bridges + straightenSlackM &&
			straight.offM <= found.offM + straightenSlackM &&
			straight.cost - straight.bridges <=
				found.cost -
					found.bridges +
					straightenWithin * distance(bx - ax, by - ay) +
					straightenSlackM
		);
	};
	const kept = [0];
	let from = 0;
	let hold = 0;
	while (from < last) {
		while (hold < holds.length && (holds[hold] ?? 0) <= from) hold += 1;
		const limit = holds[hold] ?? last;
		// Twice as far each time while a straight stretch reaches, then the farthest between.
		let near = from + 1;
		let far = near;
		for (let span = 2; from + span <= limit && reaches(from, from + span); span *= 2) {
			near = from + span;
			far = Math.min(limit, from + span * 2);
		}
		if (near < limit && far === near) far = Math.min(limit, near + 1);
		while (near < far) {
			const middle = (near + far + 1) >> 1;
			if (reaches(from, middle)) near = middle;
			else far = middle - 1;
		}
		kept.push(near);
		from = near;
	}
	return kept;
}

/**
 * A line with each of its corners rounded: a curve from a little before the corner to a little
 * after, by the corner. A curve that may not replace the corner is tried smaller, and the
 * corner is left as it is where none will do.
 */
function rounded(
	xs: number[],
	ys: number[],
	roundM: number,
	points: number,
	mayReplace: (curveX: number[], curveY: number[], cornerX: number, cornerY: number) => boolean,
): [number[], number[]] {
	const outX = [xs[0] ?? 0];
	const outY = [ys[0] ?? 0];
	for (let k = 1; k + 1 < xs.length; k++) {
		const x = xs[k] ?? 0;
		const y = ys[k] ?? 0;
		const beforeX = (xs[k - 1] ?? 0) - x;
		const beforeY = (ys[k - 1] ?? 0) - y;
		const afterX = (xs[k + 1] ?? 0) - x;
		const afterY = (ys[k + 1] ?? 0) - y;
		const before = distance(beforeX, beforeY);
		const after = distance(afterX, afterY);
		const turn =
			before > 0 && after > 0
				? Math.abs(beforeX * afterY - beforeY * afterX) / (before * after)
				: 0;
		// A corner that doubles back turns as little by this measure as one that hardly turns.
		const turnsBack = beforeX * afterX + beforeY * afterY > 0;
		let curve: [number[], number[]] | undefined;
		if (turn >= ROUTES.leastTurn || turnsBack) {
			let reach = Math.min(roundM, before / 2, after / 2);
			for (let attempt = 0; attempt < ROUTES.roundAttempts && !curve; attempt++) {
				const fromX = x + (beforeX / before) * reach;
				const fromY = y + (beforeY / before) * reach;
				const toX = x + (afterX / after) * reach;
				const toY = y + (afterY / after) * reach;
				const curveX: number[] = [];
				const curveY: number[] = [];
				for (let p = 0; p <= points; p++) {
					const t = p / points;
					const a = (1 - t) * (1 - t);
					const b = 2 * (1 - t) * t;
					const c = t * t;
					curveX.push(a * fromX + b * x + c * toX);
					curveY.push(a * fromY + b * y + c * toY);
				}
				if (mayReplace(curveX, curveY, x, y)) curve = [curveX, curveY];
				reach /= 2;
			}
		}
		if (curve) {
			outX.push(...curve[0]);
			outY.push(...curve[1]);
		} else {
			outX.push(x);
			outY.push(y);
		}
	}
	outX.push(xs[xs.length - 1] ?? 0);
	outY.push(ys[ys.length - 1] ?? 0);
	return [outX, outY];
}

/** A line with no stretch longer than a length: longer ones are cut into equal parts. */
function resampled(xs: number[], ys: number[], most: number): [number[], number[]] {
	const outX = [xs[0] ?? 0];
	const outY = [ys[0] ?? 0];
	for (let k = 1; k < xs.length; k++) {
		const ax = xs[k - 1] ?? 0;
		const ay = ys[k - 1] ?? 0;
		const bx = xs[k] ?? 0;
		const by = ys[k] ?? 0;
		const parts = Math.max(1, Math.ceil(distance(bx - ax, by - ay) / most));
		for (let p = 1; p <= parts; p++) {
			outX.push(p === parts ? bx : ax + ((bx - ax) * p) / parts);
			outY.push(p === parts ? by : ay + ((by - ay) * p) / parts);
		}
	}
	return [outX, outY];
}

/** A line without the points that lie nearer than `leastM` to the one before, each that is `held` kept. */
function spacedOut(
	xs: readonly number[],
	ys: readonly number[],
	leastM: number,
	held: Uint8Array,
): [number[], number[]] {
	const last = xs.length - 1;
	const kept: number[] = [];
	for (let k = 0; k <= last; k++) {
		const near = (other: number | undefined) =>
			other !== undefined &&
			distance((xs[k] ?? 0) - (xs[other] ?? 0), (ys[k] ?? 0) - (ys[other] ?? 0)) < leastM;
		if (held[k]) {
			while (near(kept.at(-1)) && !held[kept.at(-1) ?? 0]) kept.pop();
			kept.push(k);
		} else if (!near(kept.at(-1))) kept.push(k);
	}
	return [kept.map((k) => xs[k] ?? 0), kept.map((k) => ys[k] ?? 0)];
}

/** The farthest the wander can swing a point from where the way was found. */
function wanderMostM({ wanderM, wanderBends }: WayView): number {
	let shares = 0;
	let share = 1;
	for (let bend = 0; bend < wanderBends; bend++) {
		shares += share;
		share *= HALF;
	}
	// Each axis swings by at most the noise's reach in every bend at once.
	return wanderM * shares * NOISE_MOST * SQRT2;
}

/**
 * How far beyond its stroke's reach a way reads the world: as far as it can swing, the water it
 * keeps clear of beyond that, and the ground's height there; or as far as a rounded corner goes.
 */
export function wanderReachM(view: WayView): number {
	const swungM =
		view.wanderM > 0 ? wanderMostM(view) + view.stepM * ROUTES.wanderClearOfStep + view.cellM : 0;
	return Math.max(swungM, view.roundPastM);
}

/** How far the wander swings a point along one axis of the world: its bends there, summed. */
function swing(
	{ wanderM, wanderWavelengthM, wanderBends, wanderSeed }: WayView,
	x: number,
	y: number,
	z: number,
): number {
	let total = 0;
	let share = 1;
	let wavelengthM = wanderWavelengthM;
	for (let bend = 0; bend < wanderBends; bend++) {
		total += share * noise3(x / wavelengthM, y / wavelengthM, z, wanderSeed + bend);
		share *= HALF;
		wavelengthM *= HALF;
	}
	return wanderM * total;
}

/** How far along a line each of its points lies from the nearest point that is held. */
function freeAlong(along: Float64Array, held: Uint8Array): Float64Array {
	const count = along.length;
	const free = new Float64Array(count);
	let last = Number.NEGATIVE_INFINITY;
	for (let k = 0; k < count; k++) {
		if (held[k]) last = along[k] ?? 0;
		free[k] = (along[k] ?? 0) - last;
	}
	let next = Number.POSITIVE_INFINITY;
	for (let k = count - 1; k >= 0; k--) {
		if (held[k]) next = along[k] ?? 0;
		free[k] = Math.min(free[k] ?? 0, next - (along[k] ?? 0));
	}
	return free;
}

/**
 * A way swung aside where the ground leaves it free to wander, by a swing of the whole plane
 * anchored to the world, as a river meanders: two ways over the same ground wander alike. A
 * point is swung less where that would take it up or down the slope, as its profile minds a
 * climb. The way is held where it was found at its ends and wherever it runs over or across
 * water, and eases into its wander from each hold. Wherever the swung way comes near water or
 * leaves its stroke's reach, it is held there too, and swung again. A sea lane does not wander.
 */
function wandered(
	country: Country,
	xs: number[],
	ys: number[],
	holds: readonly number[] = [],
): [number[], number[]] {
	const { view, profile, waters, ground } = country;
	const count = xs.length;
	if (!(view.wanderM > 0) || count < 3) return [xs, ys];
	const easeM = view.wanderWavelengthM * ROUTES.wanderEaseOfWavelength;
	const clearM = view.stepM * ROUTES.wanderClearOfStep;
	const along = new Float64Array(count);
	const swingX = new Float64Array(count);
	const swingY = new Float64Array(count);
	const held = new Uint8Array(count);
	held[0] = 1;
	held[count - 1] = 1;
	for (const k of holds) held[k] = 1;
	for (let k = 0; k < count; k++) {
		const x = xs[k] ?? 0;
		const y = ys[k] ?? 0;
		if (k > 0) {
			const beforeX = xs[k - 1] ?? 0;
			const beforeY = ys[k - 1] ?? 0;
			along[k] = (along[k - 1] ?? 0) + distance(x - beforeX, y - beforeY);
			const wet =
				country.offElement(x, y) ||
				country.offElement(beforeX, beforeY) ||
				waters.crossedBy(beforeX, beforeY, x, y, []).length > 0;
			if (wet) {
				held[k - 1] = 1;
				held[k] = 1;
			}
		}
		const dx = swing(view, x, y, WANDER_Z_X);
		const dy = swing(view, x, y, WANDER_Z_Y);
		const moved = distance(dx, dy);
		if (!(moved > 0)) continue;
		if (profile.over === 'water') continue;
		// The most the ground rises or falls anywhere along the swing, over the swing's length:
		// on the floor of a valley a swing across it climbs, though its far wall may stand level.
		const heightM = ground.heightAt(x, y);
		let rise = 0;
		for (let sample = 1; sample <= ROUTES.wanderRiseSamples; sample++) {
			const t = sample / ROUTES.wanderRiseSamples;
			rise = Math.max(rise, Math.abs(ground.heightAt(x + dx * t, y + dy * t) - heightM));
		}
		const level = 1 - smoothstep(rise / moved / profile.easyGrade - ROUTES.wanderFreeOfEasy);
		swingX[k] = dx * level;
		swingY[k] = dy * level;
	}
	for (let attempt = 0; attempt < ROUTES.wanderAttempts; attempt++) {
		const free = freeAlong(along, held);
		const outX: number[] = [];
		const outY: number[] = [];
		for (let k = 0; k < count; k++) {
			const share = held[k] ? 0 : smoothstep((free[k] ?? 0) / easeM);
			outX.push((xs[k] ?? 0) + share * (swingX[k] ?? 0));
			outY.push((ys[k] ?? 0) + share * (swingY[k] ?? 0));
		}
		let met = false;
		for (let k = 0; k < count; k++) {
			if (held[k]) continue;
			const x = outX[k] ?? 0;
			const y = outY[k] ?? 0;
			if (
				country.withinElement(x, y) * view.cellM < clearM ||
				waters.near(x, y, clearM) ||
				country.beyondReach(x, y)
			) {
				held[k] = 1;
				met = true;
			}
		}
		for (let k = 0; k + 1 < count; k++) {
			if (held[k] && held[k + 1]) continue;
			const crossed = waters.crossedBy(
				outX[k] ?? 0,
				outY[k] ?? 0,
				outX[k + 1] ?? 0,
				outY[k + 1] ?? 0,
				[],
			);
			if (crossed.length > 0) {
				held[k] = 1;
				held[k + 1] = 1;
				met = true;
			}
		}
		if (!met) return [outX, outY];
	}
	return [xs, ys];
}

/**
 * Which of a way's points easing leaves where they are: its ends, each of `holds`, where it runs
 * off its element and, if asked, either side of where it crosses a watercourse.
 */
function heldOf(
	country: Country,
	way: Way,
	along: Float64Array,
	holds: readonly number[],
	holdCrossings: boolean,
): Uint8Array {
	const { points, crossings } = way;
	const count = points.length / 2;
	const held = new Uint8Array(count);
	held[0] = 1;
	held[count - 1] = 1;
	for (const k of holds) held[k] = 1;
	let next = 0;
	for (let k = 1; k < count; k++) {
		let crosses = false;
		while ((crossings[next]?.alongM ?? Number.POSITIVE_INFINITY) <= (along[k] ?? 0)) {
			crosses = true;
			next += 1;
		}
		if (offAt(country, way, k - 1) || (holdCrossings && crosses)) {
			held[k - 1] = 1;
			held[k] = 1;
		}
	}
	return held;
}

/**
 * Holds an eased way's points wherever easing took it off its element: where a point is, or
 * where a stretch between points not both held crosses a watercourse. Whether there was any.
 */
function holdToElement(
	country: Country,
	xs: readonly number[],
	ys: readonly number[],
	held: Uint8Array,
): boolean {
	const met: number[] = [];
	for (let k = 0; k < xs.length; k++) {
		const x = xs[k] ?? 0;
		const y = ys[k] ?? 0;
		if (!held[k] && country.offElement(x, y)) met.push(k);
		if (k === 0 || (held[k - 1] && held[k])) continue;
		if (country.waters.crossedBy(xs[k - 1] ?? 0, ys[k - 1] ?? 0, x, y, []).length > 0)
			met.push(k - 1, k);
	}
	for (const k of met) held[k] = 1;
	return met.length > 0;
}

/**
 * A way eased over a stretch to either side of each of its points, the nearer the more they
 * count, so no kink is left in it: over less the nearer it comes to a point that is held.
 */
function eased(
	points: Float64Array,
	along: Float64Array,
	easeM: number,
	held: Uint8Array,
): [number[], number[]] {
	const count = points.length / 2;
	const free = freeAlong(along, held);
	const xs: number[] = [];
	const ys: number[] = [];
	for (let k = 0; k < count; k++) {
		const reachM = Math.min(easeM, free[k] ?? 0);
		let sumX = 0;
		let sumY = 0;
		let sum = 0;
		// Points lie closer together on a curve: each counts for the length of line it stands for.
		const add = (j: number): boolean => {
			const near = 1 - Math.abs((along[j] ?? 0) - (along[k] ?? 0)) / reachM;
			if (!(near > 0)) return false;
			const lengthM = (along[Math.min(count - 1, j + 1)] ?? 0) - (along[Math.max(0, j - 1)] ?? 0);
			sumX += (points[j * 2] ?? 0) * near * lengthM;
			sumY += (points[j * 2 + 1] ?? 0) * near * lengthM;
			sum += near * lengthM;
			return true;
		};
		if (reachM > 0) {
			add(k);
			for (let j = k - 1; j >= 0 && add(j); j--);
			for (let j = k + 1; j < count && add(j); j++);
		}
		xs.push(sum > 0 ? sumX / sum : (points[k * 2] ?? 0));
		ys.push(sum > 0 ? sumY / sum : (points[k * 2 + 1] ?? 0));
	}
	return [xs, ys];
}

const NO_VIAS = new Float64Array();

/** What a way is found and drawn by. A sea lane's one curve takes the place of a road's rounding and wander, and may bow past its stroke's reach. */
export function wayViewFor(profile: RoutingProfile, view: WayView): WayView {
	if (profile.over === 'land') return view;
	const { metersPerMm } = view;
	return {
		...view,
		roundPastM: profile.bowMostMm * metersPerMm,
		easeM: profile.easeMm * metersPerMm,
		wanderM: 0,
	};
}

/**
 * The way a route takes: from the first point of its stroke to the last, within `corridorM`
 * of the stroke, by what its profile finds easiest, and through each of `vias` in turn,
 * wherever its bends were dragged (D10). A stroke of fewer than two points has no way.
 */
export function findWay(
	drawn: Float64Array,
	corridorM: number,
	ground: WayGround,
	courses: readonly Watercourse[],
	profile: RoutingProfile,
	given: WayView,
	vias: Float64Array = NO_VIAS,
): Way | undefined {
	if (drawn.length < 4) return undefined;
	const view = wayViewFor(profile, given);
	const thinned = thinnedStroke(drawn, view.stepM * ROUTES.thinOfStep);
	const stroke = reachingVias(thinned, vias);
	const reachM = Math.max(corridorM, view.leastCorridorM, view.stepM * SQRT2);
	const crossable = profile.over === 'land' ? courses : NO_COURSES;
	const sweep = pulledTo(thinned, vias);
	const country = new Country(stroke, reachM, ground, crossable, profile, view, sweep);
	const startX = stroke[0] ?? 0;
	const startY = stroke[1] ?? 0;
	const endX = stroke[stroke.length - 2] ?? 0;
	const endY = stroke[stroke.length - 1] ?? 0;
	const stops = [nearestWithin(country, startX, startY)];
	for (let v = 0; v + 1 < vias.length; v += 2) {
		stops.push(nearestWithin(country, vias[v] ?? 0, vias[v + 1] ?? 0));
	}
	stops.push(nearestWithin(country, endX, endY));
	const found = cheapestThrough(country, stops);
	const { stepM } = country.region;
	// The way as found: from the stroke's own first point, through the lattice, to its last.
	let xs = [startX];
	let ys = [startY];
	const none: Stretch = { cost: Number.POSITIVE_INFINITY, bridges: 0, offM: 0 };
	const stretches: Stretch[] = [];
	if (found) {
		for (const [i, j] of found.path) {
			xs.push(i * stepM);
			ys.push(j * stepM);
		}
		const lastX = xs[xs.length - 1] ?? endX;
		const lastY = ys[ys.length - 1] ?? endY;
		stretches.push(
			country.straight(startX, startY, xs[1] ?? startX, ys[1] ?? startY) ?? none,
			...found.stretches,
			country.straight(lastX, lastY, endX, endY) ?? none,
		);
	} else {
		// With no way to be found, the way runs straight through each point it must pass.
		for (let v = 0; v + 1 < vias.length; v += 2) {
			xs.push(vias[v] ?? 0);
			ys.push(vias[v + 1] ?? 0);
			stretches.push(none);
		}
		stretches.push(none);
	}
	xs.push(endX);
	ys.push(endY);
	// The way passes each point it must where that was put, not at the lattice point nearest it.
	const holds = found
		? found.junctions.map((k) => k + 1)
		: Array.from({ length: vias.length / 2 }, (_, v) => v + 1);
	holds.forEach((k, v) => {
		xs[k] = vias[v * 2] ?? 0;
		ys[k] = vias[v * 2 + 1] ?? 0;
		stretches[k - 1] =
			country.straight(xs[k - 1] ?? 0, ys[k - 1] ?? 0, xs[k] ?? 0, ys[k] ?? 0) ??
			stretches[k - 1] ??
			none;
		stretches[k] =
			country.straight(xs[k] ?? 0, ys[k] ?? 0, xs[k + 1] ?? 0, ys[k + 1] ?? 0) ??
			stretches[k] ??
			none;
	});
	if (profile.over === 'water') return sailed(country, profile, xs, ys, holds);
	const kept = straightened(country, xs, ys, stretches, holds);
	xs = kept.map((k) => xs[k] ?? 0);
	ys = kept.map((k) => ys[k] ?? 0);
	// A corner's curve keeps to the stroke's reach, and crosses no more water and runs no
	// farther off its element than the corner it replaces: rounding moves no crossing to wider water,
	// and cuts into no lake.
	const { straightenSlackM } = ROUTES;
	[xs, ys] = rounded(xs, ys, view.roundM, view.roundPoints, (curveX, curveY, x, y) => {
		const last = curveX.length - 1;
		const fromX = curveX[0] ?? x;
		const fromY = curveY[0] ?? y;
		const toX = curveX[last] ?? x;
		const toY = curveY[last] ?? y;
		const before = country.straight(fromX, fromY, x, y);
		const after = country.straight(x, y, toX, toY);
		if (!before || !after) return false;
		let cost = 0;
		let bridges = 0;
		let offM = 0;
		for (let p = 1; p <= last; p++) {
			const piece = country.straight(
				curveX[p - 1] ?? x,
				curveY[p - 1] ?? y,
				curveX[p] ?? x,
				curveY[p] ?? y,
				view.roundPastM,
			);
			if (!piece) return false;
			cost += piece.cost;
			bridges += piece.bridges;
			offM += piece.offM;
		}
		// Nor does a curve cost more over the ground than the corner, beyond what a stretch drawn
		// straight may: a bend is not rounded over the shoulder of a pass.
		const corner = before.cost - before.bridges + after.cost - after.bridges;
		const legsM = distance(x - fromX, y - fromY) + distance(toX - x, toY - y);
		return (
			bridges <= before.bridges + after.bridges + straightenSlackM &&
			offM <= before.offM + after.offM + straightenSlackM &&
			cost - bridges <= corner + view.straightenWithin * legsM + straightenSlackM
		);
	});
	[xs, ys] = resampled(xs, ys, stepM);
	const still = traced(country, xs, ys);
	const crossesAlike = (other: Way) =>
		other.crossings.length === still.crossings.length &&
		offElementOf(country, other) === offElementOf(country, still);
	const [swungX, swungY] = wandered(country, xs, ys, nearestInOrder(xs, ys, vias));
	// A swing stretches the way here and there: it is drawn through points as close as before.
	// A swung way is held wherever it came near water, so it crosses and runs afloat where the
	// way it left does; should it ever not, the way does not wander.
	const swung = swungX === xs ? still : traced(country, ...resampled(swungX, swungY, stepM));
	const run = crossesAlike(swung) ? swung : still;
	if (!(view.easeM > 0)) return run;
	const runXs = Array.from({ length: run.points.length / 2 }, (_, k) => run.points[k * 2] ?? 0);
	const runYs = Array.from({ length: runXs.length }, (_, k) => run.points[k * 2 + 1] ?? 0);
	const passed = nearestInOrder(runXs, runYs, vias);
	const along = alongOf(run);
	// Eased across its rivers where that leaves each crossing as good as it was, else up to them,
	// and then held wherever easing still took it into water.
	let held = heldOf(country, run, along, passed, false);
	for (let attempt = 0; attempt < ROUTES.easeAttempts; attempt++) {
		const [easedX, easedY] = eased(run.points, along, view.easeM, held);
		const spaced = spacedOut(easedX, easedY, stepM * ROUTES.leastSpacingOfStep, held);
		const smooth = traced(country, ...resampled(...spaced, stepM));
		const noWider = smooth.crossings.every(
			({ widthM }, k) =>
				widthM < view.brookM || widthM <= (run.crossings[k]?.widthM ?? 0) * ROUTES.easedWidthMost,
		);
		if (crossesAlike(smooth) && noWider) return smooth;
		if (attempt === 0) held = heldOf(country, run, along, passed, true);
		else if (!holdToElement(country, easedX, easedY, held)) break;
	}
	return run;
}

/** A sea lane's way, drawn as one curve through the points it was found at, passing each it must. */
function sailed(
	country: Country,
	profile: SeawayProfile,
	xs: number[],
	ys: number[],
	holds: readonly number[],
): Way {
	const { stepM, easeM, metersPerMm } = country.view;
	const points = Float64Array.from({ length: xs.length * 2 }, (_, k) =>
		k % 2 === 0 ? (xs[k / 2] ?? 0) : (ys[(k - 1) / 2] ?? 0),
	);
	const held = new Uint8Array(xs.length);
	for (const k of [0, ...holds, xs.length - 1]) held[k] = 1;
	const [easedX, easedY] = eased(points, alongOf({ points }), easeM, held);
	const sea: SeaRead = {
		offshoreM: (x, y) => country.offshoreM(x, y),
		nearHarbor: (x, y) => country.nearHarbor(x, y),
		unread: (x, y) => country.unread(x, y),
	};
	const curve = seaCurve({ xs, ys }, { xs: easedX, ys: easedY }, holds, sea, profile, {
		stepM,
		metersPerMm,
	});
	return traced(country, ...resampled([...curve.xs], [...curve.ys], stepM));
}

/** Which stretches of a way run off its element: over a lake or the sea for a road, ashore for a sea lane. */
function offAt({ profile }: Country, { afloat }: Way, stretch: number): boolean {
	return (afloat[stretch] === 1) === (profile.over === 'land');
}

/** How far a way runs off its element. */
function offElementOf(country: Country, way: Way): number {
	const { points, afloat } = way;
	let offM = 0;
	for (let k = 0; k + 1 < afloat.length; k++) {
		if (!offAt(country, way, k)) continue;
		offM += distance(
			(points[k * 2 + 2] ?? 0) - (points[k * 2] ?? 0),
			(points[k * 2 + 3] ?? 0) - (points[k * 2 + 1] ?? 0),
		);
	}
	return offM;
}

/** A way through a line's points: which of its stretches run afloat, and where it crosses water. */
function traced(country: Country, xs: number[], ys: number[]): Way {
	const { ground } = country;
	const points = new Float64Array(xs.length * 2);
	const afloat = new Uint8Array(xs.length);
	const crossings: Crossing[] = [];
	let alongM = 0;
	for (let k = 0; k < xs.length; k++) {
		const x = xs[k] ?? 0;
		const y = ys[k] ?? 0;
		points[k * 2] = x;
		points[k * 2 + 1] = y;
		if (k + 1 === xs.length) break;
		const nextX = xs[k + 1] ?? 0;
		const nextY = ys[k + 1] ?? 0;
		afloat[k] = ground.inlandAt(x, y) < 0 || ground.inlandAt(nextX, nextY) < 0 ? 1 : 0;
		const length = distance(nextX - x, nextY - y);
		if (!(length > 0)) continue;
		const { waters } = country;
		const here: { t: number; widthM: number }[] = [];
		for (const stretch of waters.crossedBy(x, y, nextX, nextY, [])) {
			const ax = waters.ax[stretch] ?? 0;
			const ay = waters.ay[stretch] ?? 0;
			const bx = waters.bx[stretch] ?? 0;
			const by = waters.by[stretch] ?? 0;
			// How far along this stretch of the way the water lies.
			const across = (bx - ax) * (nextY - y) - (by - ay) * (nextX - x);
			const t = across !== 0 ? ((bx - ax) * (ay - y) - (by - ay) * (ax - x)) / across : 0;
			here.push({ t: Math.min(1, Math.max(0, t)), widthM: waters.width[stretch] ?? 0 });
		}
		here.sort((a, b) => a.t - b.t || a.widthM - b.widthM);
		for (const { t, widthM } of here) {
			crossings.push({
				x: x + (nextX - x) * t,
				y: y + (nextY - y) * t,
				widthM,
				alongM: alongM + length * t,
			});
		}
		alongM += length;
	}
	return { points, afloat, crossings };
}
