import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { standApart } from './piece-standing';

const SIDE = 100;
const LOOKS = ['carved', 'token'] as const;
const at = (id: string, x: number, y: number) => ({ id, x, y });
const byId = (feet: { id: string; x: number; y: number }[]) =>
	new Map(feet.map((foot) => [foot.id, foot]));

describe('where pieces stand', () => {
	it('is where they were put while they are clear of each other', () => {
		const places = [at('a', 0, 0), at('b', 200, 0), at('c', 0, 200)];
		expect(byId(standApart(places, 'carved', SIDE))).toEqual(byId(places));
	});

	it('is side by side for two on one spot, and round it for a crowd', () => {
		const two = byId(standApart([at('a', 0, 0), at('b', 0, 0)], 'carved', SIDE));
		expect(two.get('a')?.y).toBe(two.get('b')?.y);
		expect(Math.abs((two.get('a')?.x ?? 0) - (two.get('b')?.x ?? 0))).toBeGreaterThan(37);
		const crowd = standApart(
			[...'abcdefgh'].map((id) => at(id, 0, 0)),
			'carved',
			SIDE,
		);
		const spread = (along: 'x' | 'y') => {
			const values = crowd.map((foot) => foot[along]);
			return Math.max(...values) - Math.min(...values);
		};
		// A round crowd, not a row of eight.
		expect(spread('x')).toBeLessThan(1.6 * SIDE);
		expect(spread('y')).toBeGreaterThan(0.4 * SIDE);
	});

	it('leaves no two on each other, moves none far, and does not depend on their order', () => {
		const spot = fc.record({
			x: fc.integer({ min: -250, max: 250 }),
			y: fc.integer({ min: -250, max: 250 }),
		});
		fc.assert(
			fc.property(
				fc.array(spot, { minLength: 2, maxLength: 12 }),
				fc.constantFrom(...LOOKS),
				(spots, look) => {
					const places = spots.map(({ x, y }, i) => at(`p${i}`, x, y));
					const feet = standApart(places, look, SIDE);
					const put = byId(places);
					feet.forEach((a, i) => {
						for (const b of feet.slice(i + 1)) {
							const clear = Math.abs(a.x - b.x) > 20 || Math.abs(a.y - b.y) > 20;
							expect(clear, `${a.id} and ${b.id}`).toBe(true);
						}
						const from = put.get(a.id);
						expect(Math.hypot(a.x - (from?.x ?? 0), a.y - (from?.y ?? 0))).toBeLessThan(3 * SIDE);
					});
					expect(byId(standApart([...places].reverse(), look, SIDE))).toEqual(byId(feet));
				},
			),
		);
	});
});

describe('pieces whose names meet', () => {
	const name = (half: number) => ({ minX: -half, maxX: half, minY: 15, maxY: 40 });

	it('ease apart by a little, so that two names side by side read as two', () => {
		const feet = byId(
			standApart(
				[
					{ ...at('a', 0, 0), name: name(42) },
					{ ...at('b', 80, 0), name: name(42) },
				],
				'carved',
				SIDE,
			),
		);
		const [a, b] = [feet.get('a')?.x ?? 0, feet.get('b')?.x ?? 0];
		expect(b - 42 - (a + 42)).toBeGreaterThan(2);
		expect(a + b).toBeCloseTo(80);
	});

	it('stay near where they were put, however long their names are, and where they are clear', () => {
		const long = standApart(
			[
				{ ...at('a', 0, 0), name: name(200) },
				{ ...at('b', 80, 0), name: name(200) },
				{ ...at('c', 40, 400), name: name(200) },
			],
			'carved',
			SIDE,
		);
		const feet = byId(long);
		expect(Math.abs(feet.get('a')?.x ?? 99)).toBeLessThanOrEqual(15);
		expect(Math.abs((feet.get('b')?.x ?? 0) - 80)).toBeLessThanOrEqual(15);
		expect(feet.get('c')).toEqual(at('c', 40, 400));
	});
});
