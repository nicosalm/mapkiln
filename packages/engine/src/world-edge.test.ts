import type { Bounds } from '@map/scene';
import { area, ClipType, type Paths64 } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ringToPath } from './geometry';
import { apply } from './surface';
import { carriedPastEdge, EdgeCarry, type WorldEdge } from './world-edge';

const QUANTUM_M = 10;
const EXTENT: Bounds = { minX: -4_000_000, minY: -2_000_000, maxX: 4_000_000, maxY: 2_000_000 };
const BLEED_M = 250_000;
const EDGE: WorldEdge = { extent: EXTENT, bleedM: BLEED_M, quantumM: QUANTUM_M };

function box({ minX, minY, maxX, maxY }: Bounds): Paths64 {
	return [
		ringToPath(Float64Array.from([minX, minY, maxX, minY, maxX, maxY, minX, maxY]), QUANTUM_M, 1),
	];
}

/** How much of the page some paths cover, in square meters. */
function covered(paths: Paths64): number {
	return paths.reduce((sum, path) => sum + area(path), 0) * QUANTUM_M * QUANTUM_M;
}

const within = (paths: Paths64, bounds: Bounds) => apply(ClipType.Intersection, paths, box(bounds));

describe('carriedPastEdge', () => {
	it('carries what reaches a side straight out past it, over the stretch it reaches', () => {
		const land = box({ minX: -500_000, minY: 1_000_000, maxX: 500_000, maxY: 2_300_000 });
		const carried = carriedPastEdge(land, EDGE);
		const inside = 1_000_000 * 1_000_000;
		expect(covered(carried)).toBeCloseTo(inside + 1_000_000 * BLEED_M, -6);
		expect(
			covered(within(carried, { ...EXTENT, minY: EXTENT.maxY, maxY: EXTENT.maxY + BLEED_M })),
		).toBeCloseTo(1_000_000 * BLEED_M, -6);
	});

	it('carries what reaches a corner round it, so the corner past both sides is filled', () => {
		const land = box({ minX: 3_000_000, minY: -2_100_000, maxX: 4_100_000, maxY: -1_000_000 });
		const carried = carriedPastEdge(land, EDGE);
		const corner = {
			minX: EXTENT.maxX,
			minY: EXTENT.minY - BLEED_M,
			maxX: EXTENT.maxX + BLEED_M,
			maxY: EXTENT.minY,
		};
		expect(covered(within(carried, corner))).toBeCloseTo(BLEED_M * BLEED_M, -6);
	});

	it('leaves what does not reach the edge as it is, and cuts what was painted past it to the world first', () => {
		const island = box({ minX: -100_000, minY: -100_000, maxX: 100_000, maxY: 100_000 });
		expect(covered(carriedPastEdge(island, EDGE))).toBeCloseTo(covered(island), -6);
		// Painted a long way past the edge, it goes on past it no farther than the edge says.
		const far = box({ minX: -100_000, minY: 1_500_000, maxX: 100_000, maxY: 3_000_000 });
		const past = within(carriedPastEdge(far, EDGE), {
			...EXTENT,
			minY: EXTENT.maxY,
			maxY: Number.MAX_SAFE_INTEGER,
		});
		expect(covered(past)).toBeCloseTo(200_000 * BLEED_M, -6);
	});

	it('changes nothing inside the world, and goes on past each side it reaches', () => {
		const side = fc.integer({ min: -4_200, max: 4_200 }).map((km) => km * 1_000);
		const rect = fc
			.tuple(side, side, side, side)
			.map(([a, b, c, d]) => ({
				minX: Math.min(a, b),
				maxX: Math.max(a, b),
				minY: Math.min(c, d) / 2,
				maxY: Math.max(c, d) / 2,
			}))
			.filter(({ minX, maxX, minY, maxY }) => maxX - minX > 10_000 && maxY - minY > 10_000);
		fc.assert(
			fc.property(fc.array(rect, { minLength: 1, maxLength: 4 }), (rects) => {
				const region = apply(ClipType.Union, [], rects.flatMap(box));
				const carried = carriedPastEdge(region, EDGE);
				const before = covered(within(region, EXTENT));
				expect(covered(within(carried, EXTENT))).toBeCloseTo(before, -4);
				// Past the edge it covers only the land carried out, never more than the edge allows.
				const reach = {
					minX: EXTENT.minX - BLEED_M,
					minY: EXTENT.minY - BLEED_M,
					maxX: EXTENT.maxX + BLEED_M,
					maxY: EXTENT.maxY + BLEED_M,
				};
				expect(covered(within(carried, reach))).toBeCloseTo(covered(carried), -4);
			}),
		);
	});
});

describe('EdgeCarry', () => {
	it('gives the very region it gave while the region and the edge are the same, as a fresh carry gives', () => {
		const carry = new EdgeCarry();
		const land = box({ minX: -4_100_000, minY: -200_000, maxX: -3_000_000, maxY: 200_000 });
		const first = carry.region(land, EDGE);
		expect(carry.region(land, EDGE)).toBe(first);
		expect(first).toEqual(carriedPastEdge(land, EDGE));
		const farther = { ...EDGE, bleedM: BLEED_M * 2 };
		expect(carry.region(land, farther)).toEqual(carriedPastEdge(land, farther));
		const set = new Map([['mountains', land]]);
		expect(carry.regions(set, EDGE)).toBe(carry.regions(set, EDGE));
	});
});
