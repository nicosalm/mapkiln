import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { splineThrough } from './spline';

const STEP = 1;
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

/**
 * How one coordinate of a curve leaves a knot, along the span on one side of it: its slope and its
 * bend there. Between two knots the curve is a cubic, whose second difference is its bend and
 * changes evenly, so both come out exact from the points beside the knot, whatever the shape.
 */
function leaving(values: readonly number[], knot: number, side: 1 | -1, step: number) {
	const value = (k: number) => values[knot + side * k] ?? 0;
	const bendAt = (k: number) => (value(k - 1) - 2 * value(k) + value(k + 1)) / (step * step);
	const change = bendAt(2) - bendAt(1);
	const bend = bendAt(1) - change;
	const slope = (value(1) - value(0)) / step - step * (bend / 2 + change / 6);
	return { slope: side * slope, bend };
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

	// Regression: this held the bend's change over a step under a fixed limit, which the sharpest
	// zigzags drawn at random passed now and then.
	it('has no corner: it leaves each knot as it came, in slope and in bend, and is straight at its ends', () => {
		fc.assert(
			fc.property(knots, ({ xs, ys }) => {
				const curve = splineThrough(xs, ys, STEP);
				const last = xs.length - 1;
				/** How far apart the points of a span are, along the line between its two knots. */
				const steps = xs.slice(1).map((x, k) => {
					const span = Math.hypot(x - (xs[k] ?? 0), (ys[k + 1] ?? 0) - (ys[k] ?? 0));
					return span / ((curve.knots[k + 1] ?? 0) - (curve.knots[k] ?? 0));
				});
				for (const values of [curve.xs, curve.ys]) {
					const beside = (k: number, side: 1 | -1) =>
						leaving(values, curve.knots[k] ?? 0, side, steps[side === 1 ? k : k - 1] ?? 0);
					for (let k = 1; k < last; k++) {
						const [before, after] = [beside(k, -1), beside(k, 1)];
						expect(after.slope).toBeCloseTo(before.slope, 8);
						expect(after.bend).toBeCloseTo(before.bend, 8);
					}
					expect(beside(0, 1).bend).toBeCloseTo(0, 8);
					expect(beside(last, -1).bend).toBeCloseTo(0, 8);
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
