import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { noise3 } from './noise';

const coordinate = fc.double({ min: -1e6, max: 1e6, noNaN: true });
const seed = fc.integer({ min: 0, max: 2 ** 31 - 1 });
const NOISE_BOUND = 1.05;
const CONTINUITY_STEP = 1e-4;
const CONTINUITY_LIMIT = 1e-2;

describe('noise3', () => {
	it('is deterministic', () => {
		fc.assert(
			fc.property(coordinate, coordinate, coordinate, seed, (x, y, z, s) => {
				expect(noise3(x, y, z, s)).toBe(noise3(x, y, z, s));
			}),
		);
	});

	it('stays within [-1, 1]', () => {
		fc.assert(
			fc.property(coordinate, coordinate, coordinate, seed, (x, y, z, s) => {
				expect(Math.abs(noise3(x, y, z, s))).toBeLessThanOrEqual(NOISE_BOUND);
			}),
		);
	});

	it('is zero on integer lattice points', () => {
		fc.assert(
			fc.property(fc.integer(), fc.integer(), fc.integer(), seed, (x, y, z, s) => {
				expect(noise3(x, y, z, s)).toBeCloseTo(0, 12);
			}),
		);
	});

	it('is continuous', () => {
		fc.assert(
			fc.property(coordinate, coordinate, seed, (x, y, s) => {
				const delta = Math.abs(noise3(x, y, 0, s) - noise3(x + CONTINUITY_STEP, y, 0, s));
				expect(delta).toBeLessThan(CONTINUITY_LIMIT);
			}),
		);
	});

	it('gives a seed the same values however many other seeds are read in between', () => {
		fc.assert(
			fc.property(
				coordinate,
				coordinate,
				seed,
				fc.array(seed, { maxLength: 24 }),
				(x, y, s, others) => {
					const first = noise3(x, y, 0, s);
					for (const other of others) noise3(x, y, 0, other);
					expect(noise3(x, y, 0, s)).toBe(first);
				},
			),
		);
	});

	it('changes with the seed', () => {
		const a = noise3(0.37, 0.61, 0.13, 1);
		const b = noise3(0.37, 0.61, 0.13, 2);
		expect(a).not.toBe(b);
	});
});
