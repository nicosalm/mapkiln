import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { niceScale } from './scale';

const MAX_WIDTH_PX = 120;
const ROUND = /^(1|2|5)0*$/;

describe('niceScale', () => {
	it('picks a round distance that fits and uses at least 40% of the space', () => {
		fc.assert(
			fc.property(fc.double({ min: 1e-6, max: 1, noNaN: true }), (ppm) => {
				const step = niceScale(ppm, MAX_WIDTH_PX);
				expect(step.widthPx).toBeLessThanOrEqual(MAX_WIDTH_PX + 1e-9);
				expect(step.widthPx).toBeGreaterThan(MAX_WIDTH_PX * 0.4);
				expect(String(Math.round(step.meters))).toMatch(ROUND);
			}),
		);
	});

	it('labels kilometers and meters', () => {
		expect(niceScale(MAX_WIDTH_PX / 500_000, MAX_WIDTH_PX).label).toBe('500 km');
		expect(niceScale(MAX_WIDTH_PX / 200, MAX_WIDTH_PX).label).toBe('200 m');
	});
});
