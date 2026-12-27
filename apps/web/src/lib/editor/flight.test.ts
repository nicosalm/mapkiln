import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
	MAX_MAGNIFICATION,
	MIN_MAGNIFICATION,
	OVERVIEW_BELOW_MAGNIFICATION,
	WORLD,
} from './config';
import { flightBetween, shareOfLongest } from './flight';
import type { View } from './view';

const ACROSS_M = WORLD.maxX - WORLD.minX;
const view = fc.record({
	centerX: fc.double({ min: WORLD.minX, max: WORLD.maxX, noNaN: true }),
	centerY: fc.double({ min: WORLD.minY, max: WORLD.maxY, noNaN: true }),
	magnification: fc.double({ min: MIN_MAGNIFICATION, max: MAX_MAGNIFICATION, noNaN: true }),
});
/** Views are compared to a meter, and to a millionth of the magnification. */
const near = (a: View, b: View) =>
	Math.hypot(a.centerX - b.centerX, a.centerY - b.centerY) < 1 &&
	Math.abs(a.magnification / b.magnification - 1) < 1e-6;

describe('the way between two views', () => {
	it('starts at the one and ends at the other', () => {
		fc.assert(
			fc.property(view, view, (from, to) => {
				const flight = flightBetween(from, to, ACROSS_M);
				expect(near(flight.at(0), from)).toBe(true);
				expect(near(flight.at(1), to)).toBe(true);
			}),
		);
	});

	it('never backs out so far that the map changes to its overview on the way', () => {
		const share = fc.double({ min: 0, max: 1, noNaN: true });
		fc.assert(
			fc.property(view, view, share, (from, to, at) => {
				const least = Math.min(from.magnification, to.magnification, OVERVIEW_BELOW_MAGNIFICATION);
				const { magnification } = flightBetween(from, to, ACROSS_M).at(at);
				expect(magnification).toBeGreaterThan(least * (1 - 1e-6));
			}),
		);
	});

	it('takes longer the farther it goes, long enough to follow, and no time to stay', () => {
		const at = { centerX: 0, centerY: 0, magnification: 4 };
		const share = (centerX: number) =>
			shareOfLongest(flightBetween(at, { ...at, centerX }, ACROSS_M));
		const screenM = ACROSS_M / at.magnification;
		expect(share(0)).toBe(0);
		expect(share(screenM / 50)).toBeGreaterThan(0.2);
		expect(share(screenM)).toBeGreaterThan(share(screenM / 50));
		expect(share(WORLD.maxX)).toBeGreaterThan(share(screenM));
	});
});
