import { edgeGenerator } from '@map/packs';
import { area, difference, FillRule, intersect, type Paths64, union, xor } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AreaFoldCache, type AreaOp } from './areas';
import { EdgeCache, naturalAreas } from './natural-edge';
import { circle, FRAME, METERS_PER_MM } from './test-fixtures';

const MM = METERS_PER_MM;
const ORDER = ['forest', 'woodland', 'scrub'] as const;
const SEED = 11;
/** A stroke whose corridor is broad enough to move its edge by the most an edge moves. */
const BROAD_CORRIDOR_M = edgeGenerator.corridorMaxMm * MM;
const MOST_M = edgeGenerator.amplitudeMaxMm * MM;
/** Where two edges cross, the clipper rounds to a whole coordinate unit, one way or the other. */
const ROUNDED_UNITS = 1;
/** Ground two outlines differ by where their edges are the same but for rounding, in square units. */
const SLIVER_UNITS2 = 1e6;

const edges = (order: readonly string[] = ORDER) => ({
	generator: edgeGenerator,
	order,
	metersPerMm: MM,
	quantumM: FRAME.quantumM,
	seed: SEED,
});

function disc(
	id: string,
	value: string | null,
	xMm: number,
	yMm: number,
	radiusMm: number,
	corridorM = BROAD_CORRIDOR_M,
	roughness = 1,
): AreaOp {
	return { id, value, shape: [circle(xMm * MM, yMm * MM, radiusMm * MM)], corridorM, roughness };
}

const paintedOf = (ops: readonly AreaOp[]) => new AreaFoldCache().fold(ops, FRAME);

function natural(ops: readonly AreaOp[], cache = new EdgeCache(), order = ORDER) {
	return naturalAreas(paintedOf(ops), ops, edges(order), cache);
}

function groundOf(paths: Paths64): number {
	return paths.reduce((sum, path) => sum + area(path), 0);
}

/** Where an outline's points lie: what an area is, whatever stroke each point came from. */
function pointsOf(paths: Paths64 | undefined): [number, number][][] {
	return (paths ?? []).map((path) => path.map(({ x, y }) => [x, y]));
}

/** The most rounding can move an outline by: a coordinate unit along the whole of its edge. */
function rounding(outline: Paths64): number {
	let edge = 0;
	for (const ring of outline) {
		ring.forEach((point, index) => {
			const next = ring[(index + 1) % ring.length] ?? point;
			edge += Math.sqrt((next.x - point.x) ** 2 + (next.y - point.y) ** 2);
		});
	}
	return edge * ROUNDED_UNITS;
}

function apartBy(one: Paths64, other: Paths64): number {
	return xor(one, other, FillRule.NonZero).reduce((sum, path) => sum + Math.abs(area(path)), 0);
}

/** How far each point of an outline lies from a point, in meters: the least and the most. */
function reachFrom(paths: Paths64, xMm: number, yMm: number): { least: number; most: number } {
	let least = Number.POSITIVE_INFINITY;
	let most = 0;
	for (const path of paths) {
		for (const { x, y } of path) {
			const away = Math.sqrt(
				(x * FRAME.quantumM - xMm * MM) ** 2 + (y * FRAME.quantumM - yMm * MM) ** 2,
			);
			least = Math.min(least, away);
			most = Math.max(most, away);
		}
	}
	return { least, most };
}

const opArbitrary = fc.record({
	x: fc.integer({ min: -40, max: 40 }),
	y: fc.integer({ min: -40, max: 40 }),
	radius: fc.integer({ min: 3, max: 25 }),
	value: fc.constantFrom('forest', 'woodland', 'scrub', null),
	corridorMm: fc.constantFrom(0, 0.5, 2, 4, 9),
	roughness: fc.constantFrom(0, 1),
});

function toOps(specs: readonly (typeof opArbitrary extends fc.Arbitrary<infer T> ? T : never)[]) {
	return specs.map(({ x, y, radius, value, corridorMm, roughness }, index) =>
		disc(`a${index}`, value, x, y, radius, corridorMm * MM, roughness),
	);
}

describe('the natural edge of painted areas', () => {
	it('moves an edge inward and never outward, by no more than the most an edge moves', () => {
		const RADIUS_MM = 30;
		const forest = natural([disc('a', 'forest', 0, 0, RADIUS_MM)]).get('forest') ?? [];
		const { least, most } = reachFrom(forest, 0, 0);
		expect(most).toBeLessThanOrEqual(RADIUS_MM * MM + ROUNDED_UNITS * FRAME.quantumM);
		expect(least).toBeGreaterThanOrEqual(RADIUS_MM * MM - MOST_M - ROUNDED_UNITS * FRAME.quantumM);
	});

	it('is rough: along one edge it is here hardly moved and there moved nearly as far as it may be', () => {
		const RADIUS_MM = 30;
		const forest = natural([disc('a', 'forest', 0, 0, RADIUS_MM)]).get('forest') ?? [];
		const { least, most } = reachFrom(forest, 0, 0);
		expect(most).toBeGreaterThan(RADIUS_MM * MM - MOST_M * 0.1);
		expect(least).toBeLessThan(RADIUS_MM * MM - MOST_M * 0.8);
		// Points no farther apart than the step an edge is cut into, so its bays are drawn round.
		const stepUnits = (edgeGenerator.stepMm * MM) / FRAME.quantumM;
		for (const ring of forest) {
			ring.forEach((point, index) => {
				const next = ring[(index + 1) % ring.length] ?? point;
				const apart = Math.sqrt((next.x - point.x) ** 2 + (next.y - point.y) ** 2);
				expect(apart).toBeLessThanOrEqual(stepUnits + (MOST_M / FRAME.quantumM) * 0.5);
			});
		}
	});

	it('keeps exactly what a stroke painted exactly painted', () => {
		const ops = [
			disc('a', 'forest', 0, 0, 30, BROAD_CORRIDOR_M, 0),
			disc('b', 'forest', 80, 0, 10, 0),
		];
		const painted = paintedOf(ops);
		const forest = naturalAreas(painted, ops, edges(), new EdgeCache()).get('forest');
		expect(forest).toBe(painted.get('forest'));
	});

	it('moves a broad stroke’s edge far and a fine stroke’s hardly: a thin stroke keeps its shape', () => {
		const kept = (radiusMm: number, corridorMm: number) => {
			const ops = [disc('a', 'forest', 0, 0, radiusMm, corridorMm * MM)];
			return (
				groundOf(natural(ops).get('forest') ?? []) / groundOf(paintedOf(ops).get('forest') ?? [])
			);
		};
		// A stroke a millimeter and a half across, with the corridor the editor gives one, three
		// tenths of its width: its edge moves by a twentieth of a millimeter at most.
		expect(kept(0.75, 0.45)).toBeGreaterThan(0.9);
		// One twice as wide gives up more of itself, and still little.
		expect(kept(1.5, 0.9)).toBeGreaterThan(0.85);
		// One 60 mm across with the broadest corridor moves by up to the most, a third of that at the mean.
		const broad = kept(30, edgeGenerator.corridorMaxMm);
		expect(broad).toBeLessThan(0.95);
		expect(broad).toBeGreaterThan(0.75);
		// The same stroke painted with a finer corridor keeps more.
		expect(kept(30, 2)).toBeGreaterThan(broad);
	});

	it('leaves nothing where nothing was painted, and no ground to two classes', () => {
		fc.assert(
			fc.property(fc.array(opArbitrary, { minLength: 1, maxLength: 7 }), (specs) => {
				const ops = toOps(specs);
				const painted = paintedOf(ops);
				const areas = naturalAreas(painted, ops, edges(), new EdgeCache());
				const everything = union([...painted.values()].flat(), FillRule.NonZero);
				const classes = [...areas.values()];
				// But for where the clipper rounds a crossing of two edges to a whole unit.
				const rounded = rounding(everything);
				const within = (paths: Paths64) =>
					paths.reduce((sum, path) => sum + Math.abs(area(path)), 0);
				for (const region of classes) {
					expect(within(difference(region, everything, FillRule.NonZero))).toBeLessThanOrEqual(
						rounded,
					);
				}
				for (let a = 0; a < classes.length; a++) {
					for (let b = a + 1; b < classes.length; b++) {
						const shared = intersect(classes[a] ?? [], classes[b] ?? [], FillRule.NonZero);
						expect(within(shared)).toBeLessThanOrEqual(rounded);
					}
				}
			}),
			{ numRuns: 60 },
		);
	});

	it('nests classes: a class rises out of the one below it with no bare ground between them', () => {
		// A forest painted inside woodland: its edge is roughened into its own ground, and the
		// woodland takes what it gave up.
		const ops = [disc('w', 'woodland', 0, 0, 40), disc('f', 'forest', 0, 0, 20)];
		const areas = natural(ops);
		const forest = areas.get('forest') ?? [];
		const woodland = areas.get('woodland') ?? [];
		const painted = paintedOf(ops);
		expect(groundOf(forest)).toBeLessThan(groundOf(painted.get('forest') ?? []) * 0.95);
		expect(groundOf(woodland)).toBeGreaterThan(0);
		// Together they are one piece of ground with no hole in it: the woodland's ring and nothing else.
		const together = union([...forest, ...woodland], FillRule.NonZero);
		expect(together).toHaveLength(1);
		// And that is the two painted as one class, roughened: the classes between change nothing of the outer edge.
		const one = natural([disc('w', 'forest', 0, 0, 40), disc('f', 'forest', 0, 0, 20)]);
		expect(apartBy(together, one.get('forest') ?? [])).toBeLessThanOrEqual(SLIVER_UNITS2);
	});

	it('gives a class the very same edge whatever is painted far from it', () => {
		const alone = [disc('a', 'forest', 0, 0, 30)];
		const cache = new EdgeCache();
		const first = natural(alone, cache).get('forest');
		const fresh = natural([...alone, disc('b', 'woodland', 200, 0, 20)]).get('forest');
		expect(pointsOf(fresh)).toEqual(pointsOf(first));
		// From a kept cache the area is the very object it was, and none of its rings is moved again.
		const moved = cache.moved;
		const kept = natural([...alone, disc('b', 'woodland', 200, 0, 20)], cache);
		expect(kept.get('forest')).toBe(first);
		expect(cache.moved).toBe(moved + 1);
	});

	it('moves an edge only where a stroke lies: the far side of a ring a stroke joins stays as it was', () => {
		const RADIUS_MM = 30;
		const alone = natural([disc('a', 'forest', 0, 0, RADIUS_MM)]).get('forest') ?? [];
		// A stroke that joins the forest on its east side.
		const joined =
			natural([disc('a', 'forest', 0, 0, RADIUS_MM), disc('b', 'forest', RADIUS_MM, 0, 8)]).get(
				'forest',
			) ?? [];
		const west = (paths: Paths64) =>
			new Set(
				paths.flatMap((path) =>
					path.filter(({ x }) => x * FRAME.quantumM < 0).map(({ x, y }) => `${x},${y}`),
				),
			);
		expect(west(joined).size).toBeGreaterThan(0);
		expect(west(joined)).toEqual(west(alone));
	});

	it('is the same from a kept cache as worked out afresh, stroke after stroke', () => {
		fc.assert(
			fc.property(fc.array(opArbitrary, { minLength: 2, maxLength: 7 }), (specs) => {
				const ops = toOps(specs);
				const cache = new EdgeCache();
				for (let count = 1; count <= ops.length; count++) {
					const some = ops.slice(0, count);
					const kept = natural(some, cache);
					const fresh = natural(some);
					expect([...kept.keys()]).toEqual([...fresh.keys()]);
					for (const [classId, region] of fresh) {
						expect(pointsOf(kept.get(classId))).toEqual(pointsOf(region));
					}
				}
				// And after an undo of the last stroke.
				const undone = ops.slice(0, -1);
				const kept = natural(undone, cache);
				for (const [classId, region] of natural(undone)) {
					expect(pointsOf(kept.get(classId))).toEqual(pointsOf(region));
				}
			}),
			{ numRuns: 40 },
		);
	});

	// Regression: where an edge of one class crossed an edge of another exactly at a point of
	// either, the clipper handed that very point to be told its source, and the fold's own point
	// took another stroke's. The next roughening of the same fold then moved that edge by
	// another stroke's corridor: a kept fold and a fresh one came out apart.
	it('leaves what was painted as it was: the same fold roughens the same again', () => {
		fc.assert(
			fc.property(fc.array(opArbitrary, { minLength: 2, maxLength: 7 }), (specs) => {
				const ops = toOps(specs);
				const painted = paintedOf(ops);
				const withSources = () =>
					JSON.stringify(
						[...painted].map(([id, region]) => [
							id,
							region.map((ring) => ring.map(({ x, y, z }) => [x, y, z])),
						]),
					);
				const before = withSources();
				const first = naturalAreas(painted, ops, edges(), new EdgeCache());
				const firstPoints = [...first].map(([id, region]) => [id, pointsOf(region)]);
				expect(withSources()).toBe(before);
				const second = naturalAreas(painted, ops, edges(), new EdgeCache());
				expect([...second].map(([id, region]) => [id, pointsOf(region)])).toEqual(firstPoints);
			}),
			{ numRuns: 300 },
		);
	});

	it('is made again under another scale, seed or order, and kept under the same', () => {
		const ops = [disc('w', 'woodland', 0, 0, 40), disc('f', 'forest', 0, 0, 20)];
		const painted = paintedOf(ops);
		const cache = new EdgeCache();
		const first = naturalAreas(painted, ops, edges(), cache);
		expect(naturalAreas(painted, ops, edges(), cache)).toBe(first);
		const seeded = naturalAreas(painted, ops, { ...edges(), seed: SEED + 1 }, cache);
		expect(pointsOf(seeded.get('woodland'))).not.toEqual(pointsOf(first.get('woodland')));
		const scaled = naturalAreas(painted, ops, { ...edges(), metersPerMm: MM * 2 }, cache);
		expect(pointsOf(scaled.get('woodland'))).not.toEqual(pointsOf(first.get('woodland')));
		// With the woodland the higher class, the forest inside it is what keeps the ground between.
		const turned = naturalAreas(painted, ops, edges(['woodland', 'forest']), cache);
		expect(groundOf(turned.get('forest') ?? [])).toBeGreaterThan(
			groundOf(first.get('forest') ?? []),
		);
		const again = naturalAreas(painted, ops, edges(), cache);
		for (const [classId, region] of first) {
			expect(pointsOf(again.get(classId))).toEqual(pointsOf(region));
		}
	});
});
