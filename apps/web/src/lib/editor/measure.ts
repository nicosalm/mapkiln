// The measure tool's state: a straight line between two world points and its length.
import type { Point } from './view';

/** Shift keeps the line at multiples of this angle: horizontal, vertical or diagonal. */
const CONSTRAIN_STEP_RADIANS = Math.PI / 4;

export interface Measurement {
	from: Point;
	to: Point;
}

export function measuredMeters({ from, to }: Measurement): number {
	return Math.hypot(to.x - from.x, to.y - from.y);
}

/** Moves `to` onto the nearest 45° direction from `from`, keeping its distance along it. */
export function constrainToAngles(from: Point, to: Point): Point {
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const angle = Math.round(Math.atan2(dy, dx) / CONSTRAIN_STEP_RADIANS) * CONSTRAIN_STEP_RADIANS;
	const along = dx * Math.cos(angle) + dy * Math.sin(angle);
	return { x: from.x + along * Math.cos(angle), y: from.y + along * Math.sin(angle) };
}
