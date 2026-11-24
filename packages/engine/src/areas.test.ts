import { area, FillRule, intersect } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AreaCaches, AreaFoldCache, type AreaOp, areasOnLand } from './areas';
import { ringToPath } from './geometry';
import { circle, FRAME } from './test-fixtures';

const CLASSES = ['forest', 'scrub', 'woodland', null] as const;
const SPAN_M = 400_000;
const MIN_RADIUS_M = 40_000;
const MAX_RADIUS_M = 160_000;
/** Shared edges may overlap by rounding; anything beyond this is a real overlap. */
const OVERLAP_TOLERANCE_UNITS2 = 1e6;

const opArbitrary = fc.record({
	cx: fc.integer({ min: -SPAN_M, max: SPAN_M }),
	cy: fc.integer({ min: -SPAN_M, max: SPAN_M }),
	radius: fc.integer({ min: MIN_RADIUS_M, max: MAX_RADIUS_M }),
	value: fc.constantFrom(...CLASSES),
});

function toOps(
	specs: { cx: number; cy: number; radius: number; value: string | null }[],
): AreaOp[] {
	return specs.map((spec, index) => ({
		id: `a${index}`,
		value: spec.value,
		shape: [circle(spec.cx, spec.cy, spec.radius)],
		corridorM: 0,
		roughness: 0,
	}));
}

describe('area fold', () => {
	it('never lets two classes overlap', () => {
		fc.assert(
			fc.property(fc.array(opArbitrary, { minLength: 1, maxLength: 8 }), (specs) => {
				const fold = new AreaFoldCache().fold(toOps(specs), FRAME);
				const classes = [...fold.entries()];
				for (let a = 0; a < classes.length; a++) {
					for (let b = a + 1; b < classes.length; b++) {
						const overlap = intersect(
							classes[a]?.[1] ?? [],
							classes[b]?.[1] ?? [],
							FillRule.NonZero,
						);
						const total = overlap.reduce((sum, path) => sum + Math.abs(area(path)), 0);
						expect(total).toBeLessThan(OVERLAP_TOLERANCE_UNITS2);
					}
				}
			}),
			{ numRuns: 40 },
		);
	});

	it('clears everything under a null stroke', () => {
		const ops = toOps([
			{ cx: 0, cy: 0, radius: 100_000, value: 'forest' },
			{ cx: 50_000, cy: 0, radius: 100_000, value: 'scrub' },
			{ cx: 0, cy: 0, radius: 400_000, value: null },
		]);
		expect(new AreaFoldCache().fold(ops, FRAME).size).toBe(0);
	});

	it('gives the latest stroke the overlap', () => {
		const ops = toOps([
			{ cx: 0, cy: 0, radius: 100_000, value: 'forest' },
			{ cx: 0, cy: 0, radius: 100_000, value: 'scrub' },
		]);
		const fold = new AreaFoldCache().fold(ops, FRAME);
		expect([...fold.keys()]).toEqual(['scrub']);
	});

	it('folds the same with a warm cache as from scratch, through undo and redo', () => {
		fc.assert(
			fc.property(
				fc.array(opArbitrary, { minLength: 2, maxLength: 10 }),
				fc.nat(),
				(specs, cut) => {
					const ops = toOps(specs);
					const prefix = ops.slice(0, cut % ops.length);
					const cache = new AreaFoldCache();
					cache.fold(ops, FRAME);
					expect(cache.fold(prefix, FRAME)).toEqual(new AreaFoldCache().fold(prefix, FRAME));
					expect(cache.fold(ops, FRAME)).toEqual(new AreaFoldCache().fold(ops, FRAME));
				},
			),
			{ numRuns: 30 },
		);
	});
});

describe('areas on land', () => {
	const land = [ringToPath(circle(0, 0, 300_000), FRAME.quantumM, 0)];
	const ops = toOps([
		{ cx: 0, cy: 0, radius: 100_000, value: 'forest' },
		{ cx: 280_000, cy: 0, radius: 100_000, value: 'scrub' },
	]);

	it('cuts every class to the land', () => {
		const areas = areasOnLand(ops, land, FRAME, new AreaCaches());
		expect([...areas.keys()].sort()).toEqual(['forest', 'scrub']);
		const painted = new AreaFoldCache().fold(ops, FRAME);
		const total = (paths: readonly { x: number; y: number }[][]) =>
			paths.reduce((sum, path) => sum + Math.abs(area(path)), 0);
		expect(total(areas.get('forest') ?? [])).toBeCloseTo(total(painted.get('forest') ?? []), -6);
		expect(total(areas.get('scrub') ?? [])).toBeLessThan(total(painted.get('scrub') ?? []) * 0.9);
	});

	// Regression: every derive cut every class against the whole coastline again, which alone
	// cost more than the budget for a one-stroke edit.
	it('is the very same result while neither the strokes nor the coast change', () => {
		const caches = new AreaCaches();
		const first = areasOnLand(ops, land, FRAME, caches);
		expect(areasOnLand([...ops], land, FRAME, caches)).toBe(first);
		const more = [...ops, ...toOps([{ cx: 0, cy: 200_000, radius: 50_000, value: 'forest' }])];
		const second = areasOnLand(more, land, FRAME, caches);
		expect(second).not.toBe(first);
		expect(areasOnLand(more, [...land], FRAME, caches)).not.toBe(second);
	});
});
