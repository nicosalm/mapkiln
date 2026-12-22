import { inkStyle } from '@map/packs';
import { markReachM, type Ring } from '@map/scene';
import { ClipType, type Paths64 } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ringToPath } from './geometry';
import {
	type Anchorage,
	markShapes,
	POINTS,
	PointCache,
	type PointFeature,
	type PointView,
	pointMarks,
	pointStandings,
	standingAt,
} from './points';
import { regionAt } from './rings';
import { apply } from './surface';
import type { Watercourse } from './terrain/watercourses';
import { circle, FRAME, METERS_PER_MM } from './test-fixtures';

const HOLD_M = 40_000;
const INSET_M = 3_000;
const ISLAND_M = 600_000;
const RIVER_Y = 100_000;
const HALF_WIDTH_M = 1_500;
const view: PointView = { frame: FRAME, holdM: HOLD_M, shoreInsetM: INSET_M };

function union(...rings: Ring[]): Paths64 {
	return apply(
		ClipType.Union,
		rings.map((ring) => ringToPath(ring, FRAME.quantumM, 0)),
		[],
	);
}

/** A river running east along a line, wet all the way. */
function riverAlong(y: number, fromX = -400_000, toX = 400_000): Watercourse {
	const points = 81;
	const course = new Float64Array(points * 2);
	for (let i = 0; i < points; i++) {
		course[i * 2] = fromX + ((toX - fromX) * i) / (points - 1);
		course[i * 2 + 1] = y;
	}
	const halves = new Float64Array(points).fill(HALF_WIDTH_M);
	const level = new Float64Array(points);
	return { course, halves, levels: level, beds: level, drops: level };
}

/** A round island with a river across it. */
function island(courses: Watercourse[] = [riverAlong(RIVER_Y)], radiusM = ISLAND_M): Anchorage {
	return { land: union(circle(0, 0, radiusM)), courses };
}

function town(parts: Partial<PointFeature> = {}): PointFeature {
	return { id: 'holt', kind: 'settlement', classId: 'town', x: 0, y: 0, ...parts };
}

function stand(feature: PointFeature, anchorage: Anchorage, cache = new PointCache()) {
	const [standing] = pointStandings([feature], anchorage, view, cache);
	if (!standing) throw new Error('a feature has a standing');
	return standing;
}

const onLand = ({ land }: Anchorage, x: number, y: number) =>
	regionAt(land, x / FRAME.quantumM, y / FRAME.quantumM) !== undefined;

describe('where a point feature stands', () => {
	it('is where it was put, when it holds on to nothing', () => {
		const put = town({ x: 120_000, y: RIVER_Y + 5_000 });
		expect(stand(put, island())).toEqual({
			...put,
			x: 120_000,
			y: RIVER_Y + 5_000,
			anchor: undefined,
		});
		expect(stand(put, island()).on).toBeUndefined();
	});

	it('is in mid-stream of the river it was put on', () => {
		const standing = stand(town({ x: 120_000, y: RIVER_Y + 20_000, anchor: 'course' }), island());
		expect(standing).toMatchObject({ x: 120_000, y: RIVER_Y, on: 'course' });
	});

	it('goes with its river when the land moves the river', () => {
		const put = town({ x: 120_000, y: RIVER_Y + 5_000, anchor: 'course' });
		const cache = new PointCache();
		expect(stand(put, island(), cache).y).toBe(RIVER_Y);
		const moved = island([riverAlong(RIVER_Y + 25_000)]);
		expect(stand(put, moved, cache)).toMatchObject({ y: RIVER_Y + 25_000, on: 'course' });
	});

	it('stays where it was put once its river is out of reach, and takes it up again', () => {
		const put = town({ x: 120_000, y: RIVER_Y, anchor: 'course' });
		const cache = new PointCache();
		const gone = island([riverAlong(RIVER_Y + HOLD_M + HALF_WIDTH_M + 2_000)]);
		expect(stand(put, gone, cache)).toMatchObject({ x: 120_000, y: RIVER_Y });
		expect(stand(put, gone, cache).on).toBeUndefined();
		expect(stand(put, island([]), cache).on).toBeUndefined();
		expect(stand(put, island(), cache)).toMatchObject({ y: RIVER_Y, on: 'course' });
	});

	it('is just inland of the shore it was put on, from either side of it', () => {
		for (const x of [ISLAND_M - 15_000, ISLAND_M + 15_000]) {
			const standing = stand(town({ x, y: 0, anchor: 'coast' }), island());
			expect(standing.on).toBe('coast');
			// The island is drawn through chords, which lie a little inside its round and meet
			// the line to its middle a little askew.
			expect(Math.abs(standing.y)).toBeLessThan(1_000);
			expect(ISLAND_M - standing.x).toBeGreaterThan(INSET_M * 0.9);
			expect(ISLAND_M - standing.x).toBeLessThan(INSET_M + 1_000);
			expect(onLand(island(), standing.x, standing.y)).toBe(true);
		}
	});

	it('goes with its shore when the coast moves, and stays put once the shore is out of reach', () => {
		const put = town({ x: ISLAND_M - 5_000, y: 0, anchor: 'coast' });
		const cache = new PointCache();
		const grown = island([], ISLAND_M + 20_000);
		expect(stand(put, grown, cache).x).toBeGreaterThan(ISLAND_M + 20_000 - INSET_M - 1_000);
		const far = island([], ISLAND_M + HOLD_M * 2);
		expect(stand(put, far, cache)).toMatchObject({ x: put.x, y: put.y });
		expect(stand(put, far, cache).on).toBeUndefined();
	});

	it('is set just inside a shore with no room for the inset', () => {
		// A spit narrower than the inset: a point put on its shore still stands on land.
		const spit = union(Float64Array.from([0, -1_000, 300_000, -1_000, 300_000, 1_000, 0, 1_000]));
		const anchorage = { land: spit, courses: [] };
		const standing = stand(town({ x: 150_000, y: 6_000, anchor: 'coast' }), anchorage);
		expect(standing.on).toBe('coast');
		expect(onLand(anchorage, standing.x, standing.y)).toBe(true);
		expect(Math.abs(standing.y)).toBeLessThanOrEqual(1_000);
		expect(1_000 - Math.abs(standing.y)).toBeLessThanOrEqual(POINTS.insideUnits * FRAME.quantumM);
	});

	it('is kept while what it holds on to stands, and worked out again when that changes', () => {
		const cache = new PointCache();
		const anchorage = island();
		const features = [
			town({ id: 'free' }),
			town({ id: 'river', x: 50_000, y: RIVER_Y + 3_000, anchor: 'course' }),
			town({ id: 'port', x: ISLAND_M - 4_000, y: 0, anchor: 'coast' }),
		];
		const first = pointStandings(features, anchorage, view, cache);
		expect(cache.stood).toBe(3);
		const again = pointStandings(features, anchorage, view, cache);
		expect(cache.stood).toBe(3);
		for (const [index, standing] of again.entries()) expect(standing).toBe(first[index]);
		// Other rivers: the town on a river alone is worked out again.
		pointStandings(features, { ...anchorage, courses: [riverAlong(RIVER_Y)] }, view, cache);
		expect(cache.stood).toBe(4);
		// Another coast: the port alone.
		pointStandings(
			features,
			island(anchorage.courses as Watercourse[], ISLAND_M + 1_000),
			view,
			cache,
		);
		expect(cache.stood).toBe(6);
	});

	it('is the same from a cache as worked out afresh, whatever changed between', () => {
		const feature = fc.record({
			x: fc.integer({ min: -700_000, max: 700_000 }),
			y: fc.integer({ min: -700_000, max: 700_000 }),
			anchor: fc.constantFrom(undefined, 'course' as const, 'coast' as const),
		});
		const world = fc.record({
			riverY: fc.integer({ min: -300_000, max: 300_000 }),
			radius: fc.integer({ min: 300_000, max: 700_000 }),
		});
		fc.assert(
			fc.property(
				fc.array(feature, { minLength: 1, maxLength: 6 }),
				fc.array(world, { minLength: 1, maxLength: 4 }),
				(put, worlds) => {
					const features = put.map(({ x, y, anchor }, index) =>
						town({ id: `p${index}`, x, y, ...(anchor ? { anchor } : {}) }),
					);
					const cache = new PointCache();
					for (const { riverY, radius } of worlds) {
						const anchorage = island([riverAlong(riverY)], radius);
						expect(pointStandings(features, anchorage, view, cache)).toEqual(
							pointStandings(features, anchorage, view, new PointCache()),
						);
					}
				},
			),
			{ numRuns: 60 },
		);
	});
});

describe('where a point put on the map would stand', () => {
	/** The river runs out past the shore: it has a mouth. */
	const anchorage = island([riverAlong(RIVER_Y, -400_000, ISLAND_M + 50_000)]);

	it('is on the river within reach, and at the point itself beyond it', () => {
		const reach = 10_000;
		expect(standingAt(120_000, RIVER_Y + 6_000, reach, anchorage, view)).toEqual({
			x: 120_000,
			y: RIVER_Y,
			on: 'course',
		});
		const beyond = RIVER_Y + HALF_WIDTH_M + reach + 1_000;
		expect(standingAt(120_000, beyond, reach, anchorage, view)).toEqual({ x: 120_000, y: beyond });
	});

	it('is on the nearer of a river and a shore, and on the river of two as near', () => {
		// The river's mouth: its water reaches the shore.
		const mouthX = Math.sqrt(ISLAND_M ** 2 - RIVER_Y ** 2);
		const byShore = standingAt(mouthX - 2_000, RIVER_Y + 30_000, 12_000, anchorage, view);
		expect(byShore.on).toBe('coast');
		const byRiver = standingAt(mouthX - 60_000, RIVER_Y + 5_000, 12_000, anchorage, view);
		expect(byRiver.on).toBe('course');
		const inWater = standingAt(390_000, RIVER_Y, 500_000, anchorage, view);
		expect(inWater.on).toBe('course');
	});

	it('is where a feature put there with what it stands on then stands, on any world', () => {
		fc.assert(
			fc.property(
				fc.integer({ min: -700_000, max: 700_000 }),
				fc.integer({ min: -700_000, max: 700_000 }),
				fc.integer({ min: 1_000, max: HOLD_M }),
				fc.integer({ min: -300_000, max: 300_000 }),
				(x, y, reachM, riverY) => {
					const world = island([riverAlong(riverY)]);
					const shown = standingAt(x, y, reachM, world, view);
					const put = town({ x, y, ...(shown.on ? { anchor: shown.on } : {}) });
					expect(stand(put, world)).toMatchObject(shown);
					if (shown.on === 'coast') expect(onLand(world, shown.x, shown.y)).toBe(true);
					if (shown.on === 'course') expect(shown.y).toBe(riverY);
				},
			),
			{ numRuns: 200 },
		);
	});
});

describe('the marks of point features', () => {
	const shapesOf = markShapes(inkStyle.symbols, METERS_PER_MM);
	const flat = () => 0;

	it('stand where their features do, lifted by the height of the ground there', () => {
		const standings = pointStandings(
			[town({ x: 5_000, y: 7_000 })],
			island(),
			view,
			new PointCache(),
		);
		const [mark] = pointMarks(standings, shapesOf, (x, y) => x + y, new PointCache());
		expect(mark).toMatchObject({ id: 'point/holt', provenance: ['holt'], x: 5_000, y: 7_000 });
		expect(mark?.heightM).toBe(12_000);
		expect(mark?.shapes).toBe(shapesOf('town'));
	});

	it('are the very marks they were while nothing of them changed, and others once it has', () => {
		const cache = new PointCache();
		const marks = (x: number, classId = 'town', heightM = 0) =>
			pointMarks(
				pointStandings([town({ x, classId })], island(), view, new PointCache()),
				shapesOf,
				() => heightM,
				cache,
			);
		const [first] = marks(0);
		expect(marks(0)[0]).toBe(first);
		expect(marks(10)[0]).not.toBe(first);
		expect(marks(0, 'city')[0]?.key).not.toBe(first?.key);
		expect(marks(0, 'town', 50)[0]?.key).not.toBe(first?.key);
	});

	it('are kept with no height read on the very ground they stood on, and read again on any other', () => {
		const cache = new PointCache();
		const standings = pointStandings(
			[town({ id: 'a', x: 0 }), town({ id: 'b', x: 20_000 })],
			island(),
			view,
			new PointCache(),
		);
		let reads = 0;
		const sloping = (lift: number) => (x: number, y: number) => {
			reads += 1;
			return x / 100 + y + lift;
		};
		const low = {};
		const first = pointMarks(standings, shapesOf, sloping(0), cache, low);
		expect(reads).toBe(standings.length);
		// The same standings on the same ground: the very marks, and nothing read.
		const again = pointMarks([...standings], shapesOf, sloping(0), cache, low);
		expect(reads).toBe(standings.length);
		expect(again).toEqual(first);
		again.forEach((mark, index) => {
			expect(mark).toBe(first[index]);
		});
		// One standing made anew where it stood: its height is read, and its mark is the one it was.
		const [a, b] = standings;
		if (!a || !b) throw new Error('two towns stand');
		const moved = pointMarks([a, { ...b }], shapesOf, sloping(0), cache, low);
		expect(reads).toBe(standings.length + 1);
		expect(moved[1]).toBe(first[1]);
		// Other ground: every height is read, and the marks are those a fresh look gives.
		const raised = pointMarks([a, b], shapesOf, sloping(50), cache, {});
		expect(reads).toBe(standings.length * 2 + 1);
		expect(raised).toEqual(pointMarks([a, b], shapesOf, sloping(50), new PointCache()));
		expect(raised[0]?.heightM).toBe((first[0]?.heightM ?? 0) + 50);
	});

	it('leave out a class the style has no mark for', () => {
		const standings = pointStandings(
			[town({ id: 'a' }), town({ id: 'b', classId: 'no-such-class' })],
			island(),
			view,
			new PointCache(),
		);
		expect(pointMarks(standings, shapesOf, flat, new PointCache()).map(({ id }) => id)).toEqual([
			'point/a',
		]);
	});

	it('grow with what they mark: a village, a town, a city, a capital', () => {
		const reaches = ['village', 'town', 'city', 'capital'].map((classId) =>
			markReachM({ shapes: shapesOf(classId) ?? [] }),
		);
		expect(reaches).toEqual([...reaches].sort((a, b) => a - b));
		expect(new Set(reaches).size).toBe(reaches.length);
	});
});
