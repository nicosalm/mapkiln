// Borders on watercourses (DATA_MODEL §6 step 6). Nobody paints a border along a river to the
// meter. Where an outline was painted near a watercourse, it is carried onto the water: every
// point of it within the snap distance moves to the point of the course nearest it, and
// between two such points the outline runs along the course itself, through its own points
// and no others. A little farther off an outline is drawn toward the water, the less the
// farther it lies, so a border leaves a river in a curve and not in a step.
//
// Where more than one watercourse draws a point, it is drawn toward the one that draws it most
// strongly, and by no more than that one outdoes the next: midway between two rivers an
// outline stays where it was painted, and one that passes from one river's hold into
// another's is never thrown from side to side.
//
// Where a point is carried depends on where it lies and on the stretch of outline around it,
// never on which territory's outline it is: the two territories either side of a border carry
// it alike, onto the same water, and nothing opens between them. Where two watercourses both
// run within the snap distance, a point goes onto the one its stretch of border runs nearest
// along.
import { area, FillRule, type Path64, type Paths64, union } from 'clipper2-ts';
import { wetOf } from './course-water';
import { distance } from './geometry';
import type { Watercourse } from './terrain/watercourses';

export interface SnapView {
	/** Meters per stored coordinate unit. */
	quantumM: number;
	/** An outline within this far of a watercourse runs along it. */
	snapM: number;
	/** One within this much farther is drawn toward it, the less the farther it lies. */
	easeM: number;
}

export const SNAP = {
	/**
	 * An edge near a watercourse is divided where it crosses the lines of a world-anchored
	 * grid, this share of the snap distance apart: so it can follow the water, and so the same
	 * edge is divided at the same places whichever outline it belongs to.
	 */
	gridOfSnap: 0.125,
	/** The watercourses' stretches are looked up in buckets this share of an outline's reach wide. */
	bucketOfReach: 0.5,
	/**
	 * Between two points carried onto one watercourse, an outline runs along the water if that
	 * is no longer than this many snap distances; farther apart they lie on two arms of it, and
	 * the outline goes straight across.
	 */
	alongMostOfSnap: 3,
	/**
	 * Toward its source a watercourse draws an outline less and less: not at all at the source
	 * itself, and in full this many snap distances down from it.
	 */
	sourceFadeOfSnap: 1,
	/**
	 * A ring thinner than this many coordinate units, taking its area over half its length, is
	 * no ground and no gap: it is what rounding leaves where an outline ran back along itself.
	 */
	sliverUnits: 2,
	/**
	 * Of two watercourses within the snap distance of a point, the one a border runs nearest
	 * along is told over this many snap distances of the border either side of the point: a
	 * stretch the two territories either side of it share.
	 */
	windowOfSnap: 2,
} as const;

const HALF = 0.5;
const STRETCH_VALUES = 4;
/** Bucket indexes fit in 20 bits on any world, so (i, j) packs into one exact number. */
const BUCKET_OFFSET = 2 ** 19;
const BUCKET_STRIDE = 2 ** 20;
/** Two divisions of an edge closer together than this share of it are one. */
const SAME_DIVISION = 1e-9;
const MIN_RING_POINTS = 3;

function smooth(value: number): number {
	const t = Math.min(1, Math.max(0, value));
	return t * t * (3 - 2 * t);
}

function bucketKey(i: number, j: number): number {
	return (i + BUCKET_OFFSET) * BUCKET_STRIDE + j + BUCKET_OFFSET;
}

/** The nearest point of one course's water to a point. */
interface Hit {
	/** The course's place among the courses. */
	course: number;
	/** Where on the course: the point it lies at or past, and how far on toward the next. */
	at: number;
	/** In meters. */
	x: number;
	y: number;
	distance: number;
	/** How far down the course's water from its source, in meters. */
	down: number;
}

/** The water of every course by place: straight stretches, in buckets. */
export class CourseIndex {
	/** Per stretch: ax, ay, bx, by in meters. */
	private readonly ends: Float64Array;
	private readonly courseOf: Int32Array;
	/** Per stretch: the point of its course it starts at. */
	private readonly pointOf: Int32Array;
	/** Per course: how far down its water each of its points lies, from its first wet point. */
	private readonly downs: Float64Array[];
	private readonly firstWet: Int32Array;
	private readonly lastWet: Int32Array;
	private readonly buckets = new Map<number, number[]>();

	constructor(
		readonly courses: readonly Watercourse[],
		private readonly bucketM: number,
	) {
		let count = 0;
		for (const course of courses) {
			const wet = wetOf(course);
			if (wet) count += wet.to - wet.from;
		}
		this.ends = new Float64Array(count * STRETCH_VALUES);
		this.courseOf = new Int32Array(count);
		this.pointOf = new Int32Array(count);
		this.firstWet = new Int32Array(courses.length);
		this.lastWet = new Int32Array(courses.length);
		this.downs = [];
		let s = 0;
		for (const [c, course] of courses.entries()) {
			const wet = wetOf(course);
			const down = new Float64Array(wet ? wet.to - wet.from + 1 : 0);
			this.downs.push(down);
			if (!wet) continue;
			this.firstWet[c] = wet.from;
			this.lastWet[c] = wet.to;
			for (let i = wet.from; i < wet.to; i++) {
				const ax = course.course[i * 2] ?? 0;
				const ay = course.course[i * 2 + 1] ?? 0;
				const bx = course.course[i * 2 + 2] ?? 0;
				const by = course.course[i * 2 + 3] ?? 0;
				this.ends.set([ax, ay, bx, by], s * STRETCH_VALUES);
				this.courseOf[s] = c;
				this.pointOf[s] = i;
				down[i - wet.from + 1] = (down[i - wet.from] ?? 0) + distance(bx - ax, by - ay);
				this.eachBucket(ax, ay, bx, by, (key) => {
					const held = this.buckets.get(key);
					if (held) held.push(s);
					else this.buckets.set(key, [s]);
				});
				s += 1;
			}
		}
	}

	private eachBucket(
		ax: number,
		ay: number,
		bx: number,
		by: number,
		visit: (key: number) => void,
	): void {
		const { bucketM } = this;
		const toI = Math.floor(Math.max(ax, bx) / bucketM);
		const toJ = Math.floor(Math.max(ay, by) / bucketM);
		for (let j = Math.floor(Math.min(ay, by) / bucketM); j <= toJ; j++) {
			for (let i = Math.floor(Math.min(ax, bx) / bucketM); i <= toI; i++) visit(bucketKey(i, j));
		}
	}

	/** Whether any water lies in the buckets a rectangle given in meters touches. */
	reaches(minX: number, minY: number, maxX: number, maxY: number): boolean {
		let found = false;
		this.eachBucket(minX, minY, maxX, maxY, (key) => {
			found ||= this.buckets.has(key);
		});
		return found;
	}

	/** How far down a course's water a place on it lies, in meters. */
	downAt(course: number, at: number): number {
		const down = this.downs[course];
		const first = this.firstWet[course] ?? 0;
		const point = Math.floor(at);
		const from = down?.[point - first] ?? 0;
		const to = down?.[point - first + 1] ?? from;
		return from + (to - from) * (at - point);
	}

	/**
	 * For every course whose water runs beside a point within a distance of it, the nearest
	 * point of that water. A course that only ends near the point, with none of its water
	 * beside it, is not counted: past the end of a river nothing is carried onto it.
	 */
	near(x: number, y: number, withinM: number): Hit[] {
		const best = new Map<number, Hit>();
		const seen = new Set<number>();
		const { ends, bucketM } = this;
		const toI = Math.floor((x + withinM) / bucketM);
		const toJ = Math.floor((y + withinM) / bucketM);
		for (let j = Math.floor((y - withinM) / bucketM); j <= toJ; j++) {
			for (let i = Math.floor((x - withinM) / bucketM); i <= toI; i++) {
				for (const s of this.buckets.get(bucketKey(i, j)) ?? []) {
					if (seen.has(s)) continue;
					seen.add(s);
					const ax = ends[s * STRETCH_VALUES] ?? 0;
					const ay = ends[s * STRETCH_VALUES + 1] ?? 0;
					const dx = (ends[s * STRETCH_VALUES + 2] ?? 0) - ax;
					const dy = (ends[s * STRETCH_VALUES + 3] ?? 0) - ay;
					const lengthSquared = dx * dx + dy * dy;
					const along =
						lengthSquared > 0
							? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / lengthSquared))
							: 0;
					const onX = ax + dx * along;
					const onY = ay + dy * along;
					const away = distance(x - onX, y - onY);
					if (away > withinM) continue;
					const course = this.courseOf[s] ?? 0;
					const held = best.get(course);
					if (held && held.distance <= away) continue;
					const at = (this.pointOf[s] ?? 0) + along;
					best.set(course, { course, at, x: onX, y: onY, distance: away, down: 0 });
				}
			}
		}
		const hits: Hit[] = [];
		for (const hit of best.values()) {
			if (hit.at <= (this.firstWet[hit.course] ?? 0) || hit.at >= (this.lastWet[hit.course] ?? 0)) {
				continue;
			}
			hit.down = this.downAt(hit.course, hit.at);
			hits.push(hit);
		}
		return hits.sort((a, b) => a.course - b.course);
	}

	/** How far a point lies from the nearest water, or `withinM` when none is that near. */
	distance(x: number, y: number, withinM: number): number {
		let nearest = withinM * withinM;
		const { ends, bucketM } = this;
		const toI = Math.floor((x + withinM) / bucketM);
		const toJ = Math.floor((y + withinM) / bucketM);
		for (let j = Math.floor((y - withinM) / bucketM); j <= toJ; j++) {
			for (let i = Math.floor((x - withinM) / bucketM); i <= toI; i++) {
				for (const s of this.buckets.get(bucketKey(i, j)) ?? []) {
					const ax = ends[s * STRETCH_VALUES] ?? 0;
					const ay = ends[s * STRETCH_VALUES + 1] ?? 0;
					const dx = (ends[s * STRETCH_VALUES + 2] ?? 0) - ax;
					const dy = (ends[s * STRETCH_VALUES + 3] ?? 0) - ay;
					const lengthSquared = dx * dx + dy * dy;
					const along =
						lengthSquared > 0
							? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / lengthSquared))
							: 0;
					const offX = x - ax - dx * along;
					const offY = y - ay - dy * along;
					nearest = Math.min(nearest, offX * offX + offY * offY);
				}
			}
		}
		return Math.sqrt(nearest);
	}

	/** Where a course's water ends: its last point, and that point's place on it. */
	mouth(course: number): { at: number; x: number; y: number } {
		const at = this.lastWet[course] ?? 0;
		return { at, ...this.pointAt(course, at) };
	}

	/** Where on a course the point nearest a place on it lies, in meters. */
	pointAt(course: number, at: number): { x: number; y: number } {
		const points = this.courses[course]?.course;
		const k = Math.round(at);
		return { x: points?.[k * 2] ?? 0, y: points?.[k * 2 + 1] ?? 0 };
	}

	/**
	 * The place on a course of a point given in meters, if the course's water runs through it:
	 * where a stream joins a river, the stream's last point is a point of the river.
	 */
	placeOn(course: number, x: number, y: number, withinM: number): number | undefined {
		return this.near(x, y, withinM).find((hit) => hit.course === course)?.at;
	}

	/**
	 * The points of a course from the one nearest a place on it to the one nearest another, in
	 * that order, as x, y pairs in meters. An outline carried onto a course runs through the
	 * course's own points alone, so two outlines along one stretch of water are the very same
	 * line there, and one that runs back along itself encloses nothing.
	 */
	through(course: number, from: number, to: number, out: number[]): void {
		const points = this.courses[course]?.course;
		if (!points) return;
		const first = Math.round(from);
		const last = Math.round(to);
		const step = first <= last ? 1 : -1;
		for (let k = first; k !== last + step; k += step) {
			out.push(points[k * 2] ?? 0, points[k * 2 + 1] ?? 0);
		}
	}
}

/** The index of some courses' water, with buckets sized for how far an outline is carried. */
export function courseIndex(courses: readonly Watercourse[], view: SnapView): CourseIndex {
	return new CourseIndex(courses, (view.snapM + view.easeM) * SNAP.bucketOfReach);
}

/** A ring's points in meters, its edges near water divided along a world-anchored grid. */
function divided(ring: Path64, index: CourseIndex, view: SnapView): number[] {
	const { quantumM, snapM, easeM } = view;
	const gridM = snapM * SNAP.gridOfSnap;
	const reachM = snapM + easeM;
	const points: number[] = [];
	const divisions: number[] = [];
	const divided: number[] = [];
	for (const [k, from] of ring.entries()) {
		const to = ring[(k + 1) % ring.length] ?? from;
		const ax = from.x * quantumM;
		const ay = from.y * quantumM;
		const bx = to.x * quantumM;
		const by = to.y * quantumM;
		points.push(ax, ay);
		const near = index.reaches(
			Math.min(ax, bx) - reachM,
			Math.min(ay, by) - reachM,
			Math.max(ax, bx) + reachM,
			Math.max(ay, by) + reachM,
		);
		if (!near) continue;
		// An edge is divided from the same one of its ends whichever outline it belongs to: two
		// outlines that share a border run it in opposite directions, and must come to the very
		// same points, to the last bit, or the two may round a place on the water apart.
		const forward = from.x < to.x || (from.x === to.x && from.y < to.y);
		const [ox, oy, ex, ey] = forward ? [ax, ay, bx, by] : [bx, by, ax, ay];
		divisions.length = 0;
		for (const [a, b] of [
			[ox, ex],
			[oy, ey],
		] as const) {
			if (a === b) continue;
			const last = Math.floor(Math.max(a, b) / gridM);
			for (let line = Math.ceil(Math.min(a, b) / gridM); line <= last; line++) {
				const share = (line * gridM - a) / (b - a);
				if (share > 0 && share < 1) divisions.push(share);
			}
		}
		divisions.sort((a, b) => a - b);
		divided.length = 0;
		let before = 0;
		for (const share of divisions) {
			if (share - before < SAME_DIVISION) continue;
			divided.push(ox + (ex - ox) * share, oy + (ey - oy) * share);
			before = share;
		}
		if (forward) {
			points.push(...divided);
		} else {
			for (let d = divided.length - 2; d >= 0; d -= 2) {
				points.push(divided[d] ?? 0, divided[d + 1] ?? 0);
			}
		}
	}
	return points;
}

/**
 * For each point of a ring, the course it is carried onto: of the courses running within the
 * snap distance of it, the one the ring runs nearest along over a stretch either side of the
 * point (`SNAP.windowOfSnap`), and of two it runs as near, the nearer to the point itself. A
 * border is one stretch of the two outlines either side of it, so both carry it onto the same
 * water. A border along a river stays on it past the mouths of the streams that join it, and
 * one that follows a stream down to a river stays on the stream until it gets there.
 */
function carriedOnto(
	points: readonly number[],
	hits: readonly Hit[][],
	{ snapM, easeM, quantumM }: SnapView,
): (Hit | undefined)[] {
	const count = points.length / 2;
	const reachM = snapM + easeM;
	const windowUnits = Math.round((snapM * SNAP.windowOfSnap) / quantumM);
	const steps = Float64Array.from({ length: count }, (_, k) => {
		const next = (k + 1) % count;
		const stepM = distance(
			(points[next * 2] ?? 0) - (points[k * 2] ?? 0),
			(points[next * 2 + 1] ?? 0) - (points[k * 2 + 1] ?? 0),
		);
		return Math.round(stepM / quantumM);
	});
	const courses = new Set<number>();
	for (const found of hits) {
		for (const hit of found) if (hit.distance <= snapM) courses.add(hit.course);
	}
	/**
	 * For each course, how far from it the ring runs on average over the stretch about each
	 * point within the snap distance of it. Where the course is out of reach, it counts as
	 * being at the edge of reach. Distances and steps are whole coordinate units, so the sums
	 * are exact: the two outlines either side of a border walk it in opposite directions, and
	 * must come to the very same average.
	 */
	const nearAlong = new Map<number, Float64Array>();
	const reachUnits = Math.round(reachM / quantumM);
	for (const course of courses) {
		const away = new Float64Array(count).fill(reachUnits);
		const within = new Uint8Array(count);
		hits.forEach((found, k) => {
			const hit = found.find((each) => each.course === course);
			if (!hit) return;
			away[k] = Math.min(reachUnits, Math.round(hit.distance / quantumM));
			if (hit.distance <= snapM) within[k] = 1;
		});
		const mean = new Float64Array(count).fill(Number.POSITIVE_INFINITY);
		for (let k = 0; k < count; k++) {
			if (!within[k]) continue;
			// Twice each step's mean distance, so every term is a whole number.
			let sum = 0;
			let length = 0;
			for (const way of [1, -1]) {
				let run = 0;
				let i = k;
				for (let taken = 0; taken < count; taken++) {
					const j = (i + way + count) % count;
					const step = steps[way > 0 ? i : j] ?? 0;
					if (run + step > windowUnits) break;
					sum += ((away[i] ?? 0) + (away[j] ?? 0)) * step;
					run += step;
					i = j;
				}
				length += run;
			}
			mean[k] = length > 0 ? sum / (length * 2) : (away[k] ?? reachUnits);
		}
		nearAlong.set(course, mean);
	}
	// Compared in whole coordinate units, so a tie is a tie in every browser; of courses that
	// tie both ways, the first listed: the hits come in the courses' order.
	return hits.map((found, k) => {
		let chosen: Hit | undefined;
		let least = Number.POSITIVE_INFINITY;
		let nearest = Number.POSITIVE_INFINITY;
		for (const hit of found) {
			if (hit.distance > snapM) continue;
			const along = Math.round(nearAlong.get(hit.course)?.[k] ?? reachUnits);
			const here = Math.round(hit.distance / quantumM);
			if (along < least || (along === least && here < nearest)) {
				least = along;
				nearest = here;
				chosen = hit;
			}
		}
		return chosen;
	});
}

/**
 * The water from a place on one course to a place on another by way of where the two meet,
 * where one of them ends in the other: added to `out` when both places lie near that meeting,
 * down each course, and the border was painted near it at both points. A border goes round by
 * a meeting of waters it was painted near, never by one far off.
 */
function throughTheirMeeting(
	index: CourseIndex,
	from: Hit,
	to: Hit,
	/** Where the two points were painted: x and y of the one, then of the other. */
	painted: readonly [number, number, number, number],
	{ snapM, quantumM }: SnapView,
	out: number[],
): void {
	const alongMostM = snapM * SNAP.alongMostOfSnap;
	const nearMeeting = (course: number, place: number, hit: Hit) =>
		Math.abs(index.downAt(course, place) - hit.down) <= alongMostM;
	const paintedNear = ({ x, y }: { x: number; y: number }) =>
		distance(painted[0] - x, painted[1] - y) <= snapM &&
		distance(painted[2] - x, painted[3] - y) <= snapM;
	const mouth = index.mouth(from.course);
	const joins = index.placeOn(to.course, mouth.x, mouth.y, quantumM);
	if (
		joins !== undefined &&
		paintedNear(mouth) &&
		nearMeeting(from.course, mouth.at, from) &&
		nearMeeting(to.course, joins, to)
	) {
		index.through(from.course, from.at, mouth.at, out);
		index.through(to.course, joins, to.at, out);
		return;
	}
	const other = index.mouth(to.course);
	const joined = index.placeOn(from.course, other.x, other.y, quantumM);
	if (
		joined !== undefined &&
		paintedNear(other) &&
		nearMeeting(from.course, joined, from) &&
		nearMeeting(to.course, other.at, to)
	) {
		index.through(from.course, from.at, joined, out);
		index.through(to.course, other.at, to.at, out);
	}
}

/** Where a point of a ring is drawn: toward a place on a course, by a share of the way there. */
interface Drawn {
	/** The course, and the place on it, the point is drawn toward. */
	toward: Hit;
	/** How far it is drawn: 1 all the way onto the water, less the farther off it lay. */
	pull: number;
}

/**
 * How strongly a watercourse draws a point from its nearest place: in full within the snap
 * distance, the less the farther beyond it, and the less the nearer that place lies to the
 * course's source.
 */
function strengthOf(hit: Hit, { snapM, easeM }: SnapView): number {
	const near = hit.distance <= snapM ? 1 : 1 - smooth((hit.distance - snapM) / easeM);
	return near * smooth(hit.down / (snapM * SNAP.sourceFadeOfSnap));
}

/**
 * Where a point is drawn, given the nearest place of every course within reach of it and the
 * course it is carried onto, if any runs within the snap distance. A course that draws it in
 * full has it. Otherwise it is drawn toward the course that draws it most strongly, by as much
 * as that one outdoes the next, so that the pull falls to nothing where two draw it alike and
 * rises to the whole way where one draws it in full: wherever the course it is drawn toward
 * changes, it is not drawn at all.
 */
function drawnToward(
	found: readonly Hit[],
	carried: Hit | undefined,
	view: SnapView,
): Drawn | undefined {
	if (carried && strengthOf(carried, view) >= 1) return { toward: carried, pull: 1 };
	let toward: Hit | undefined;
	let most = 0;
	let next = 0;
	// Of courses that draw it alike the first listed: the hits come in the courses' order.
	for (const hit of found) {
		const strength = strengthOf(hit, view);
		if (strength > most) {
			next = most;
			most = strength;
			toward = hit;
		} else if (strength > next) {
			next = strength;
		}
	}
	if (!toward) return undefined;
	// A course that draws it in full has it, though it is not the one the outline keeps to longest.
	if (most >= 1) return { toward, pull: 1 };
	return most > next ? { toward, pull: (most - next) / (1 - next) } : undefined;
}

/** A ring carried onto the watercourses near it: nothing where none of it is near any. */
function snapRing(ring: Path64, index: CourseIndex, view: SnapView): Path64 | undefined {
	const { quantumM, snapM, easeM } = view;
	const reachM = snapM + easeM;
	const points = divided(ring, index, view);
	const count = points.length / 2;
	const hits: Hit[][] = [];
	let any = false;
	for (let k = 0; k < count; k++) {
		const found = index.near(points[k * 2] ?? 0, points[k * 2 + 1] ?? 0, reachM);
		hits.push(found);
		any ||= found.length > 0;
	}
	if (!any) return undefined;
	const onto = carriedOnto(points, hits, view);
	const drawn = hits.map((found, k) => drawnToward(found, onto[k], view));
	const alongMostM = snapM * SNAP.alongMostOfSnap;
	const out: Path64 = [];
	const along: number[] = [];
	const push = (x: number, y: number) => {
		const point = { x: Math.round(x / quantumM), y: Math.round(y / quantumM), z: 0 };
		const last = out[out.length - 1];
		if (!last || last.x !== point.x || last.y !== point.y) out.push(point);
	};
	for (let k = 0; k < count; k++) {
		const x = points[k * 2] ?? 0;
		const y = points[k * 2 + 1] ?? 0;
		const here = drawn[k];
		if (!here) {
			push(x, y);
			continue;
		}
		const next = drawn[(k + 1) % count];
		const nextX = points[((k + 1) % count) * 2] ?? 0;
		const nextY = points[((k + 1) % count) * 2 + 1] ?? 0;
		const { toward, pull } = here;
		// A point is drawn toward one of the course's own points, and between two points drawn
		// toward one course the outline is drawn toward every point of the course between them:
		// so on the water it runs through the course's points and no others, and beside the
		// water it follows a bend as the water does, never straight across it.
		const onward =
			next !== undefined &&
			next.toward.course === toward.course &&
			Math.abs(toward.down - next.toward.down) <= alongMostM;
		along.length = 0;
		index.through(toward.course, toward.at, onward ? next.toward.at : toward.at, along);
		const steps = along.length / 2 - 1;
		for (let b = 0; b + 1 < along.length; b += 2) {
			const share = steps > 0 ? b / 2 / steps : 0;
			const fromX = x + (nextX - x) * share;
			const fromY = y + (nextY - y) * share;
			const by = onward ? pull + (next.pull - pull) * share : pull;
			push(fromX + ((along[b] ?? 0) - fromX) * by, fromY + ((along[b + 1] ?? 0) - fromY) * by);
		}
		if (next && pull >= 1 && next.pull >= 1 && next.toward.course !== toward.course) {
			// From one course to another the outline keeps to the water where the two meet: down
			// this one to where it joins the other, or along this one to where the other joins it.
			along.length = 0;
			throughTheirMeeting(index, toward, next.toward, [x, y, nextX, nextY], view, along);
			for (let b = 0; b + 1 < along.length; b += 2) push(along[b] ?? 0, along[b + 1] ?? 0);
		}
	}
	const first = out[0];
	const last = out[out.length - 1];
	if (first && last && out.length > 1 && first.x === last.x && first.y === last.y) out.pop();
	return out.length >= MIN_RING_POINTS ? out : [];
}

/**
 * An outline with its edges on the watercourses they were painted near. An outline no part of
 * which is near any water is the very object it was.
 */
export function snapOutline(outline: Paths64, index: CourseIndex, view: SnapView): Paths64 {
	if (!(view.snapM > 0)) return outline;
	let changed = false;
	const rings = outline.map((ring) => {
		const snapped = snapRing(ring, index, view);
		changed ||= snapped !== undefined;
		return snapped ?? ring;
	});
	if (!changed) return outline;
	// A ring carried onto a river may double back along it, or cross itself where it was
	// drawn in: what it encloses once round is its ground.
	return union(
		rings.filter((ring) => ring.length >= MIN_RING_POINTS),
		FillRule.Positive,
	).filter((ring) => !isSliver(ring));
}

/** Whether a ring is too thin to be ground or a gap in it. */
function isSliver(ring: Path64): boolean {
	let around = 0;
	let from = ring[ring.length - 1];
	for (const to of ring) {
		if (from) around += distance(to.x - from.x, to.y - from.y);
		from = to;
	}
	return Math.abs(area(ring)) < SNAP.sliverUnits * around * HALF;
}
