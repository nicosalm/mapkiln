import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cosSin } from './angle';

const angle = fc.double({ min: -1e3, max: 1e3, noNaN: true });
const TOLERANCE = 1e-12;

describe('cosSin', () => {
	it('matches Math.cos and Math.sin closely', () => {
		fc.assert(
			fc.property(angle, (radians) => {
				const [cos, sin] = cosSin(radians);
				expect(Math.abs(cos - Math.cos(radians))).toBeLessThan(TOLERANCE);
				expect(Math.abs(sin - Math.sin(radians))).toBeLessThan(TOLERANCE);
			}),
		);
	});

	it('lands on the unit circle', () => {
		fc.assert(
			fc.property(angle, (radians) => {
				const [cos, sin] = cosSin(radians);
				expect(Math.abs(cos * cos + sin * sin - 1)).toBeLessThan(TOLERANCE);
			}),
		);
	});

	it('is exact at quarter turns', () => {
		expect(cosSin(0)).toEqual([1, 0]);
		expect(cosSin(Math.PI)[0]).toBe(-1);
		expect(cosSin(-Math.PI / 2)[1]).toBe(-1);
	});
});
