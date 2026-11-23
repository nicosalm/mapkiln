import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Fingerprint, hash2, hashString, mix32, toUnit } from './hash';

const int32 = fc.integer({ min: -(2 ** 31), max: 2 ** 31 - 1 });
const BUCKETS = 16;
const SAMPLES = 64_000;
const MAX_BUCKET_DEVIATION = 0.05;

describe('hash', () => {
	it('is deterministic', () => {
		fc.assert(
			fc.property(int32, int32, int32, (x, y, seed) => {
				expect(hash2(x, y, seed)).toBe(hash2(x, y, seed));
			}),
		);
	});

	it('produces unsigned 32-bit integers', () => {
		fc.assert(
			fc.property(int32, (x) => {
				const h = mix32(x);
				expect(Number.isInteger(h)).toBe(true);
				expect(h).toBeGreaterThanOrEqual(0);
				expect(h).toBeLessThan(2 ** 32);
			}),
		);
	});

	it('maps to the unit interval', () => {
		fc.assert(
			fc.property(int32, int32, int32, (x, y, seed) => {
				const u = toUnit(hash2(x, y, seed));
				expect(u).toBeGreaterThanOrEqual(0);
				expect(u).toBeLessThan(1);
			}),
		);
	});

	it('distributes neighboring cells evenly', () => {
		const counts = new Array<number>(BUCKETS).fill(0);
		const side = Math.sqrt(SAMPLES);
		for (let x = 0; x < side; x++) {
			for (let y = 0; y < side; y++) {
				const bucket = Math.floor(toUnit(hash2(x, y, 0)) * BUCKETS);
				counts[bucket] = (counts[bucket] ?? 0) + 1;
			}
		}
		const expected = (side * side) / BUCKETS;
		for (const count of counts) {
			expect(Math.abs(count - expected) / expected).toBeLessThan(MAX_BUCKET_DEVIATION);
		}
	});
});

describe('Fingerprint', () => {
	it('is deterministic and order-sensitive', () => {
		const ab = new Fingerprint().add(1).add(2).digest();
		expect(new Fingerprint().add(1).add(2).digest()).toBe(ab);
		expect(new Fingerprint().add(2).add(1).digest()).not.toBe(ab);
	});

	it('distinguishes byte runs of different lengths', () => {
		const one = new Fingerprint().addBytes(new Uint8Array([0])).digest();
		const two = new Fingerprint().addBytes(new Uint8Array([0, 0])).digest();
		expect(one).not.toBe(two);
	});
});

describe('hashString', () => {
	it('is deterministic and separates names and seeds', () => {
		fc.assert(
			fc.property(fc.string(), int32, (text, seed) => {
				expect(hashString(text, seed)).toBe(hashString(text, seed));
			}),
		);
		expect(hashString('forest', 7)).not.toBe(hashString('marsh', 7));
		expect(hashString('forest', 7)).not.toBe(hashString('forest', 8));
	});
});
