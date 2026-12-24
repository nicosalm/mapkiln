// A smooth line through points: a natural cubic spline, whose bends ease into one another and
// straighten out at its ends. Only + - * / and sqrt are used, so every browser draws the same one.
import { distance } from './geometry';

/** The second derivative of a cubic is this many times its leading coefficient's share of the span. */
const CUBIC = 6;

/** How sharply a coordinate bends at each knot, for the curve to bend alike on either side of it: not at all at its ends. */
function bendsAt(along: readonly number[], values: readonly number[]): Float64Array {
	const last = values.length - 1;
	const bends = new Float64Array(values.length);
	// One equation a knot, each naming its neighbors' bends: solved down the knots, then back up.
	const carried = new Float64Array(values.length);
	for (let k = 1; k < last; k++) {
		const before = (along[k] ?? 0) - (along[k - 1] ?? 0);
		const after = (along[k + 1] ?? 0) - (along[k] ?? 0);
		const slopeBefore = ((values[k] ?? 0) - (values[k - 1] ?? 0)) / before;
		const slopeAfter = ((values[k + 1] ?? 0) - (values[k] ?? 0)) / after;
		const pivot = 2 * (before + after) - before * (carried[k - 1] ?? 0);
		carried[k] = after / pivot;
		bends[k] = (CUBIC * (slopeAfter - slopeBefore) - before * (bends[k - 1] ?? 0)) / pivot;
	}
	for (let k = last - 1; k > 0; k--) {
		bends[k] = (bends[k] ?? 0) - (carried[k] ?? 0) * (bends[k + 1] ?? 0);
	}
	return bends;
}

export interface Spline {
	xs: number[];
	ys: number[];
	/** Which of its points each knot is. */
	knots: number[];
}

/** The spline through knots, no two the same in turn, drawn in steps of at most `stepM` of the knots' own line. */
export function splineThrough(xs: readonly number[], ys: readonly number[], stepM: number): Spline {
	const along = [0];
	for (let k = 1; k < xs.length; k++) {
		const span = distance((xs[k] ?? 0) - (xs[k - 1] ?? 0), (ys[k] ?? 0) - (ys[k - 1] ?? 0));
		along.push((along[k - 1] ?? 0) + span);
	}
	const bendX = bendsAt(along, xs);
	const bendY = bendsAt(along, ys);
	const drawn: Spline = { xs: [xs[0] ?? 0], ys: [ys[0] ?? 0], knots: [0] };
	for (let k = 0; k + 1 < xs.length; k++) {
		const span = (along[k + 1] ?? 0) - (along[k] ?? 0);
		const pull = (span * span) / CUBIC;
		const steps = Math.max(1, Math.ceil(span / stepM));
		for (let step = 1; step <= steps; step++) {
			const to = step / steps;
			const from = 1 - to;
			const at = (values: readonly number[], bends: Float64Array) =>
				from * (values[k] ?? 0) +
				to * (values[k + 1] ?? 0) +
				((from * from * from - from) * (bends[k] ?? 0) +
					(to * to * to - to) * (bends[k + 1] ?? 0)) *
					pull;
			drawn.xs.push(at(xs, bendX));
			drawn.ys.push(at(ys, bendY));
		}
		drawn.knots.push(drawn.xs.length - 1);
	}
	return drawn;
}
