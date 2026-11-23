import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { constrainToAngles, measuredMeters } from './measure';

const coordinate = fc.double({ min: -1e6, max: 1e6, noNaN: true });
const point = fc.record({ x: coordinate, y: coordinate });
const EIGHTH_TURN = Math.PI / 4;
const TOLERANCE = 1e-6;

describe('measure', () => {
	it('measures straight-line distance', () => {
		expect(measuredMeters({ from: { x: 0, y: 0 }, to: { x: 3_000, y: 4_000 } })).toBe(5_000);
	});

	it('Shift keeps the line horizontal, vertical or diagonal, never longer than drawn', () => {
		fc.assert(
			fc.property(point, point, (from, to) => {
				const straight = constrainToAngles(from, to);
				const length = Math.hypot(straight.x - from.x, straight.y - from.y);
				expect(length).toBeLessThanOrEqual(Math.hypot(to.x - from.x, to.y - from.y) + TOLERANCE);
				if (length > TOLERANCE) {
					const steps = Math.atan2(straight.y - from.y, straight.x - from.x) / EIGHTH_TURN;
					expect(Math.abs(steps - Math.round(steps))).toBeLessThan(TOLERANCE);
				}
			}),
		);
	});
});
