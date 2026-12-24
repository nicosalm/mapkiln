import { area, FillRule, intersect, type Paths64, union, xor } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AreaCaches, AreaFoldCache, type AreaOp, areasOnLand, standingOps } from './areas';
import { ringToPath } from './geometry';
import { circle, FRAME } from './test-fixtures';

const CLASSES = ['forest', 'scrub', 'woodland', null] as const;
const SPAN_M = 400_000;
const MIN_RADIUS_M = 40_000;
const MAX_RADIUS_M = 160_000;
/** Shared edges may overlap by rounding; anything beyond this is a real overlap. */
const OVERLAP_TOLERANCE_UNITS2 = 1e6;
/** The clipper rounds where two edges cross to a whole coordinate unit: one way or the other, by this much. */
const ROUNDED_BY_UNITS = 1;

/** How much ground one of two outlines covers and the other does not, in square units. */
function apartBy(one: Paths64, other: Paths64): number {
	return xor(one, other, FillRule.NonZero).reduce((sum, path) => sum + Math.abs(area(path)), 0);
}

/** The most rounding can move an outline by: a coordinate unit along the whole of its edge. */
function rounding(outline: Paths64): number {
	let edge = 0;
	for (const ring of outline) {
		ring.forEach((point, index) => {
			const next = ring[(index + 1) % ring.length] ?? point;
			edge += Math.hypot(next.x - point.x, next.y - point.y);
		});
	}
	return edge * ROUNDED_BY_UNITS;
}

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

	/** Islands as a coast has them: rings that never overlap, here by joining circles that do. */
	const islandArbitrary = fc.record({
		cx: fc.integer({ min: -SPAN_M * 3, max: SPAN_M * 3 }),
		cy: fc.integer({ min: -SPAN_M, max: SPAN_M }),
		radius: fc.integer({ min: MIN_RADIUS_M, max: MAX_RADIUS_M * 2 }),
	});
	const coastOf = (islands: { cx: number; cy: number; radius: number }[]): Paths64 =>
		union(
			islands.map(({ cx, cy, radius }) => ringToPath(circle(cx, cy, radius), FRAME.quantumM, 0)),
			FillRule.NonZero,
		);

	// Regression: the property below asked for the very points of a cut against the whole coast,
	// and failed about one run in thirty-five. The clipper works out where two edges cross within
	// the band between two neighboring heights of vertices, of any ring it is given: here the
	// far island rounds one crossing of the forest's cut a coordinate unit the other way.
	it('cuts a class to the rounding of a cut against the whole coast, whatever island lies far off', () => {
		const strokes = toOps([
			{ cx: -148_622, cy: 0, radius: 157_710, value: 'forest' },
			{ cx: 0, cy: 0, radius: 40_000, value: 'forest' },
		]);
		const coast = coastOf([
			{ cx: 0, cy: -131_579, radius: 204_364 },
			{ cx: -346_336, cy: -177_779, radius: 40_000 },
		]);
		const near = areasOnLand(strokes, coast, FRAME, new AreaCaches()).get('forest') ?? [];
		const region = new AreaFoldCache().fold(strokes, FRAME).get('forest') ?? [];
		const whole = intersect(region, coast, FillRule.NonZero);
		expect(near.map((ring) => ring.length)).toEqual(whole.map((ring) => ring.length));
		const moved = near.flatMap((ring, r) =>
			ring.filter((point, k) => point.x !== whole[r]?.[k]?.x || point.y !== whole[r]?.[k]?.y),
		);
		expect(moved).toHaveLength(1);
		expect(apartBy(near, whole)).toBeLessThanOrEqual(rounding(whole));
	});

	it('cuts each class as a cut against the whole coast would, to the rounding of a crossing', () => {
		fc.assert(
			fc.property(
				fc.array(opArbitrary, { minLength: 1, maxLength: 8 }),
				fc.array(islandArbitrary, { minLength: 1, maxLength: 6 }),
				(specs, islands) => {
					const strokes = toOps(specs);
					const coast = coastOf(islands);
					const areas = areasOnLand(strokes, coast, FRAME, new AreaCaches());
					for (const [classId, region] of new AreaFoldCache().fold(strokes, FRAME)) {
						const whole = intersect(region, coast, FillRule.NonZero);
						expect(apartBy(areas.get(classId) ?? [], whole)).toBeLessThanOrEqual(rounding(whole));
					}
				},
			),
			{ numRuns: 60 },
		);
	});

	it('gives what a fresh cut gives after any run of strokes and changes to the coast', () => {
		fc.assert(
			fc.property(
				fc.array(opArbitrary, { minLength: 2, maxLength: 8 }),
				fc.array(fc.array(islandArbitrary, { minLength: 1, maxLength: 5 }), {
					minLength: 2,
					maxLength: 4,
				}),
				fc.array(fc.tuple(fc.nat(), fc.nat()), { minLength: 2, maxLength: 6 }),
				(specs, coasts, steps) => {
					const strokes = toOps(specs);
					const lands = coasts.map(coastOf);
					const caches = new AreaCaches();
					for (const [count, which] of steps) {
						const some = strokes.slice(0, 1 + (count % strokes.length));
						const coast = lands[which % lands.length] ?? [];
						expect(areasOnLand(some, coast, FRAME, caches)).toEqual(
							areasOnLand(some, coast, FRAME, new AreaCaches()),
						);
					}
				},
			),
			{ numRuns: 40 },
		);
	});

	// Every class was cut again whenever any stroke of the layer or any part of the coast
	// changed, though most strokes touch one class and most coast edits one bay.
	it('keeps a class’s area the very object it was when another class is painted, or the coast changes far from it', () => {
		const island = (cx: number, radius = 250_000) =>
			ringToPath(circle(cx, 0, radius), FRAME.quantumM, 0);
		const west = island(-700_000);
		const east = island(700_000);
		const strokes = toOps([
			{ cx: -700_000, cy: 0, radius: 100_000, value: 'forest' },
			{ cx: 700_000, cy: 0, radius: 100_000, value: 'scrub' },
		]);
		const caches = new AreaCaches();
		const first = areasOnLand(strokes, [west, east], FRAME, caches);
		expect(caches.cuts).toBe(2);
		// More scrub in the east: the forest in the west is as it was.
		const more = [
			...strokes,
			...toOps([{ cx: 760_000, cy: 0, radius: 60_000, value: 'scrub' }]).map((op) => ({
				...op,
				id: 'more',
			})),
		];
		const second = areasOnLand(more, [west, east], FRAME, caches);
		expect(second.get('forest')).toBe(first.get('forest'));
		expect(second.get('scrub')).not.toBe(first.get('scrub'));
		expect(caches.cuts).toBe(3);
		// The eastern island grows: only what is painted on it is cut again, and it comes out the
		// very area it was.
		const third = areasOnLand(more, [west, island(700_000, 300_000)], FRAME, caches);
		expect(third.get('forest')).toBe(second.get('forest'));
		expect(third.get('scrub')).toBe(second.get('scrub'));
		expect(caches.cuts).toBe(4);
		// The island shrinks to less than its scrub: the scrub is cut to it.
		const small = island(700_000, 90_000);
		const shrunk = areasOnLand(more, [west, small], FRAME, caches);
		expect(shrunk.get('forest')).toBe(third.get('forest'));
		expect(shrunk.get('scrub')).not.toBe(third.get('scrub'));
		expect(caches.cuts).toBe(5);
		// A new island far from both: nothing painted is cut again.
		const fourth = areasOnLand(more, [west, small, island(2_000_000)], FRAME, caches);
		expect(fourth.get('forest')).toBe(shrunk.get('forest'));
		expect(fourth.get('scrub')).toBe(shrunk.get('scrub'));
		expect(caches.cuts).toBe(5);
	});
});

describe('standingOps', () => {
	const tables = new Set(['plateau']);
	const painted = (...values: (string | null)[]) =>
		toOps(values.map((value) => ({ cx: 0, cy: 0, radius: MIN_RADIUS_M, value })));
	const standing = (...values: (string | null)[]) =>
		standingOps(painted(...values), tables).map(({ id, value }) => [id, value]);

	it('is empty when no other relief was painted after a plateau', () => {
		expect(standing()).toEqual([]);
		expect(standing('hills', 'marsh')).toEqual([]);
		expect(standing('hills', 'marsh', 'plateau', null)).toEqual([]);
	});

	it('leaves out the relief painted over a plateau, and keeps what erases one', () => {
		expect(standing('hills', 'plateau', 'mountains', 'marsh', 'hills', null, 'plateau')).toEqual([
			['a1', 'plateau'],
			['a5', null],
			['a6', 'plateau'],
		]);
	});
});
