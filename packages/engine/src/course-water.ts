// The water of watercourses, looked up by place: which stretch of a course is wet, and where
// the nearest water to a point lies. Names and point features both hold on to rivers by it.
import { distance } from './geometry';
import type { Watercourse } from './terrain/watercourses';

/** The stretch of a course that carries water, and where it lies. */
export interface Wet {
	/** The first and last points of the stretch. */
	from: number;
	to: number;
	bounds: { minX: number; minY: number; maxX: number; maxY: number };
	/** Half the water's width where it is widest. */
	widestHalf: number;
}

const wetStretches = new WeakMap<Watercourse, Wet | null>();

export function wetOf(course: Watercourse): Wet | undefined {
	let wet = wetStretches.get(course);
	if (wet === undefined) {
		const { halves, course: points } = course;
		const from = halves.findIndex((half) => half > 0);
		wet = null;
		if (from >= 0) {
			const bounds = {
				minX: Number.POSITIVE_INFINITY,
				minY: Number.POSITIVE_INFINITY,
				maxX: Number.NEGATIVE_INFINITY,
				maxY: Number.NEGATIVE_INFINITY,
			};
			let to = from;
			let widestHalf = 0;
			// A course has its dry valley above its source, and never dries up below it.
			for (let i = Math.max(0, from - 1); i < halves.length; i++) {
				const x = points[i * 2] ?? 0;
				const y = points[i * 2 + 1] ?? 0;
				bounds.minX = Math.min(bounds.minX, x);
				bounds.maxX = Math.max(bounds.maxX, x);
				bounds.minY = Math.min(bounds.minY, y);
				bounds.maxY = Math.max(bounds.maxY, y);
				widestHalf = Math.max(widestHalf, halves[i] ?? 0);
				to = i;
			}
			wet = { from: Math.max(0, from - 1), to, bounds, widestHalf };
		}
		wetStretches.set(course, wet);
	}
	return wet ?? undefined;
}

export interface NearestCourse {
	course: Watercourse;
	x: number;
	y: number;
	/** How far the point lies from the water's edge, in whole coordinate units; none inside it. */
	distance: number;
}

/** The nearest water of any course to a point in world meters, within a distance of its banks. */
export function nearestCourse(
	courses: readonly Watercourse[],
	quantumM: number,
	x: number,
	y: number,
	withinM: number,
): NearestCourse | undefined {
	let best: NearestCourse | undefined;
	for (const course of courses) {
		const wet = wetOf(course);
		if (!wet) continue;
		const reach = withinM + wet.widestHalf;
		const { bounds } = wet;
		if (
			x < bounds.minX - reach ||
			x > bounds.maxX + reach ||
			y < bounds.minY - reach ||
			y > bounds.maxY + reach
		) {
			continue;
		}
		const { course: points, halves } = course;
		for (let i = wet.from; i < wet.to; i++) {
			const ax = points[i * 2] ?? 0;
			const ay = points[i * 2 + 1] ?? 0;
			const alongX = (points[i * 2 + 2] ?? 0) - ax;
			const alongY = (points[i * 2 + 3] ?? 0) - ay;
			const lengthSquared = alongX * alongX + alongY * alongY;
			const t =
				lengthSquared > 0
					? Math.min(1, Math.max(0, ((x - ax) * alongX + (y - ay) * alongY) / lengthSquared))
					: 0;
			const onX = ax + alongX * t;
			const onY = ay + alongY * t;
			const half = (halves[i] ?? 0) + ((halves[i + 1] ?? 0) - (halves[i] ?? 0)) * t;
			const fromBank = Math.max(0, distance(x - onX, y - onY) - half);
			if (fromBank > withinM) continue;
			const away = Math.round(fromBank / quantumM);
			if (!best || away < best.distance) best = { course, x: onX, y: onY, distance: away };
		}
	}
	return best;
}
