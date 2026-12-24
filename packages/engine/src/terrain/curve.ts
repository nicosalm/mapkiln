const HALF = 0.5;

/** One axis of a Catmull-Rom curve through four points, at `t` between the middle two. */
export function through(p0: number, p1: number, p2: number, p3: number, t: number): number {
	return (
		HALF *
		(2 * p1 +
			(p2 - p0) * t +
			(2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
			(3 * p1 - p0 - 3 * p2 + p3) * t * t * t)
	);
}

/** The derivative of `through` at the same point. */
export function heading(p0: number, p1: number, p2: number, p3: number, t: number): number {
	return (
		HALF *
		(p2 - p0 + 2 * (2 * p0 - 5 * p1 + 4 * p2 - p3) * t + 3 * (3 * p1 - p0 - 3 * p2 + p3) * t * t)
	);
}
