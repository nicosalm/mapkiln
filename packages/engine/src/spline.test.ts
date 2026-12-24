import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { splineThrough } from './spline';

const STEP = 1;
/** How much a bend may change over a step, in radians for each unit of length: a corner's is ten times this. */
const MOST_CHANGE = 0.06;
/** Knots far enough apart, of a line that never doubles back on itself. */
const knots = fc
	.array(
		fc.record({
			span: fc.double({ min: 20, max: 300, noNaN: true }),
			turn: fc.double({ min: -1, max: 1, noNaN: true }),
		}),
		{ minLength: 2, maxLength: 8 },
	)
	.map((legs) => {
		const xs = [0];
		const ys = [0];
		for (const { span, turn } of legs) {
			xs.push((xs.at(-1) ?? 0) + Math.cos(turn) * span);
			ys.push((ys.at(-1) ?? 0) + Math.sin(turn) * span);
		}
		return { xs, ys };
	});

/** How far the way turns at each point of a line but its ends, in radians for each unit of length. */
function bends(xs: readonly number[], ys: readonly number[]): number[] {
	return xs.slice(1, -1).map((x, k) => {
		const [beforeX, beforeY] = [x - (xs[k] ?? 0), (ys[k + 1] ?? 0) - (ys[k] ?? 0)];
		const [afterX, afterY] = [(xs[k + 2] ?? 0) - x, (ys[k + 2] ?? 0) - (ys[k + 1] ?? 0)];
		const turn = Math.atan2(
			beforeX * afterY - beforeY * afterX,
			beforeX * afterX + beforeY * afterY,
		);
		return turn / ((Math.hypot(beforeX, beforeY) + Math.hypot(afterX, afterY)) / 2);
	});
}

describe('a spline', () => {
	it('passes through every knot, and says which of its points each is', () => {
		fc.assert(
			fc.property(knots, ({ xs, ys }) => {
				const curve = splineThrough(xs, ys, STEP);
				expect(curve.knots).toHaveLength(xs.length);
				curve.knots.forEach((at, k) => {
					expect(curve.xs[at]).toBeCloseTo(xs[k] ?? 0, 6);
					expect(curve.ys[at]).toBeCloseTo(ys[k] ?? 0, 6);
				});
			}),
		);
	});

	it('bends smoothly: from one step to the next its bend hardly changes, at a knot as anywhere', () => {
		fc.assert(
			fc.property(knots, ({ xs, ys }) => {
				const curve = splineThrough(xs, ys, STEP);
				const bent = bends(curve.xs, curve.ys);
				for (let k = 1; k < bent.length; k++) {
					expect(Math.abs((bent[k] ?? 0) - (bent[k - 1] ?? 0))).toBeLessThan(MOST_CHANGE);
				}
			}),
		);
	});

	it('is the straight line between two knots, and the same line drawn from either end', () => {
		const straight = splineThrough([0, 30], [0, 40], STEP);
		expect(straight.xs).toHaveLength(51);
		straight.xs.forEach((x, k) => {
			expect(x * 40).toBeCloseTo((straight.ys[k] ?? 0) * 30, 9);
		});
		const [xs, ys] = [
			[0, 100.5, 180.2, 330.7],
			[0, 40.3, -20.9, 10.1],
		];
		const there = splineThrough(xs, ys, STEP);
		const back = splineThrough(xs.toReversed(), ys.toReversed(), STEP);
		there.xs.forEach((x, k) => {
			expect(back.xs.at(-1 - k)).toBeCloseTo(x, 9);
			expect(back.ys.at(-1 - k)).toBeCloseTo(there.ys[k] ?? 0, 9);
		});
	});
});
