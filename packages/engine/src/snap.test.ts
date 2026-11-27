import { area, difference, FillRule, intersect, type Paths64, union } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { regionAt } from './rings';
import { courseIndex, SNAP, type SnapView, snapOutline } from './snap';
import type { Watercourse } from './terrain/watercourses';

const QUANTUM_M = 10;
const KM = 1_000;
const SNAP_KM = 40;
const EASE_KM = 40;
const VIEW: SnapView = { quantumM: QUANTUM_M, snapM: SNAP_KM * KM, easeM: EASE_KM * KM };
/** A river's points are this far apart. */
const STEP_KM = 2;

type Point = readonly [number, number];

/** An outline through points given in kilometers, the ground on its left as it is walked. */
function outline(...points: Point[]): Paths64 {
	const ring = points.map(([x, y]) => ({
		x: Math.round((x * KM) / QUANTUM_M),
		y: Math.round((y * KM) / QUANTUM_M),
		z: 0,
	}));
	return union([ring], FillRule.NonZero);
}

/** A course through points given in kilometers, wet from its first point. */
function courseThrough(points: readonly Point[]): Watercourse {
	const course = Float64Array.from(points.flatMap(([x, y]) => [x * KM, y * KM]));
	const level = new Float64Array(points.length);
	return {
		course,
		halves: new Float64Array(points.length).fill(1_500),
		levels: level,
		beds: level,
		drops: level,
	};
}

/** A river from one point to another, in kilometers, with a point every `STEP_KM` and a swing of its own. */
function river(from: Point, to: Point, swingKm = 0): Watercourse {
	const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
	const count = Math.round(length / STEP_KM);
	const across: Point = [-(to[1] - from[1]) / length, (to[0] - from[0]) / length];
	return courseThrough(
		Array.from({ length: count + 1 }, (_, i): Point => {
			const t = i / count;
			const swing = swingKm * Math.sin(t * Math.PI * 6);
			// Adding zero leaves no minus sign on a nought.
			return [
				from[0] + (to[0] - from[0]) * t + across[0] * swing + 0,
				from[1] + (to[1] - from[1]) * t + across[1] * swing + 0,
			];
		}),
	);
}

function snapped(painted: Paths64, courses: readonly Watercourse[]): Paths64 {
	return snapOutline(painted, courseIndex(courses, VIEW), VIEW);
}

function holds(ground: Paths64, x: number, y: number): boolean {
	return regionAt(ground, (x * KM) / QUANTUM_M, (y * KM) / QUANTUM_M) !== undefined;
}

const sizeOf = (paths: Paths64) => paths.reduce((sum, ring) => sum + area(ring), 0);

/** An outline's eastern edge between two latitudes, in kilometers, from north to south. */
function easternEdge(ground: Paths64, fromY: number, toY: number): { x: number; y: number }[] {
	return ground
		.flat()
		.map(({ x, y }) => ({ x: (x * QUANTUM_M) / KM, y: (y * QUANTUM_M) / KM }))
		.filter(({ x, y }) => x > -100 && y > fromY && y < toY)
		.sort((a, b) => a.y - b.y);
}

/**
 * How far sideways the steepest step of an edge painted from north to south runs, for each
 * kilometer it goes south. A border may swing across the ground between two rivers; a jump
 * runs straight across it.
 */
function steepestSwing(edge: readonly { x: number; y: number }[]): number {
	return Math.max(
		...edge.slice(1).map((point, index) => {
			const before = edge[index] ?? point;
			return Math.abs(point.x - before.x) / Math.max(point.y - before.y, Number.EPSILON);
		}),
	);
}
/** No step of a border that was painted straight south swings more than this for each kilometer south. */
const STEEPEST_SWING = 5;
const SQUARE_KM = (KM / QUANTUM_M) ** 2;
const HALF_OF = 0.5;

/** The river every test but the last few has: straight south down the middle. */
const MAIN = river([0, -600], [0, 600]);
/** The ground west of a line through the given points, and the ground east of it. */
const westOf = (...line: Point[]) => outline([-500, -500], ...line, [-500, 500]);
const eastOf = (...line: Point[]) => outline([500, 500], ...[...line].reverse(), [500, -500]);

describe('an outline painted near a watercourse', () => {
	it('runs along the water, through the watercourse’s own points', () => {
		const painted = westOf([15, -500], [15, 500]);
		const carried = snapped(painted, [MAIN]);
		for (const y of [-400, -137, 0, 250, 399]) {
			expect(holds(carried, -1, y)).toBe(true);
			expect(holds(carried, 1, y)).toBe(false);
		}
		// Along the river its points are the river's, and no others.
		const onRiver = carried
			.flat()
			.filter(({ x, y }) => x > -100 && Math.abs(y * QUANTUM_M) < 400 * KM);
		expect(onRiver.length).toBeGreaterThan(300);
		for (const { x, y } of onRiver) {
			expect(x).toBe(0);
			expect(Math.abs((y * QUANTUM_M) % (STEP_KM * KM))).toBe(0);
		}
	});

	it('keeps to where it was painted beyond the reach of the water', () => {
		const far = SNAP_KM + EASE_KM + 5;
		const carried = snapped(westOf([far, -400], [far, 400]), [MAIN]);
		for (const y of [-300, 0, 300]) {
			expect(holds(carried, far - 1, y)).toBe(true);
			expect(holds(carried, far + 1, y)).toBe(false);
		}
		// With nothing of it near any water, it is the very outline it was.
		const apart = outline([200, -300], [400, -300], [400, 300], [200, 300]);
		expect(snapped(apart, [MAIN])).toBe(apart);
		expect(snapped(westOf([15, -500], [15, 500]), [])).toEqual(westOf([15, -500], [15, 500]));
	});

	it('is drawn toward the water between the two distances, the less the farther it lies', () => {
		const offsets = [SNAP_KM + 4, SNAP_KM + 12, SNAP_KM + 20, SNAP_KM + 28, SNAP_KM + 36];
		let last = 0;
		for (const offset of offsets) {
			const carried = snapped(westOf([offset, -500], [offset, 500]), [MAIN]);
			// Where the border now lies on the line y = 0: the farthest east the ground reaches.
			const reach = Math.max(
				...carried
					.flat()
					.filter(({ y }) => Math.abs(y * QUANTUM_M) < 5 * KM)
					.map(({ x }) => (x * QUANTUM_M) / KM),
			);
			expect(reach).toBeGreaterThan(last);
			expect(reach).toBeLessThan(offset);
			last = reach;
		}
	});

	it('leaves the water in a curve, not in a step', () => {
		// Along the river in the north, then away from it to the south-east.
		const carried = snapped(westOf([0, -500], [0, 0], [400, 400]), [MAIN]);
		const border = carried
			.flat()
			.map(({ x, y }) => ({ x: (x * QUANTUM_M) / KM, y: (y * QUANTUM_M) / KM }))
			.filter(({ x, y }) => x > -100 && y > -50 && y < 150)
			.sort((a, b) => a.y - b.y);
		expect(border.length).toBeGreaterThan(20);
		for (const [index, point] of border.entries()) {
			const before = border[index - 1];
			if (!before) continue;
			// It never doubles back toward the river, and no stretch of it jumps across the ground.
			expect(point.x).toBeGreaterThanOrEqual(before.x - 1e-6);
			expect(Math.hypot(point.x - before.x, point.y - before.y)).toBeLessThan(SNAP_KM / 2);
		}
		// On the river while it was painted within the snap distance of it, and back where it was painted beyond the reach.
		expect(border.filter(({ y }) => y < SNAP_KM - 5).every(({ x }) => x === 0)).toBe(true);
		expect(holds(carried, 100, 110)).toBe(true);
		expect(holds(carried, 112, 110)).toBe(false);
	});

	it('crosses a river squarely as it was painted', () => {
		const north = outline([-500, -500], [500, -500], [500, 0], [-500, 0]);
		const carried = snapped(north, [MAIN]);
		for (const x of [-120, -60, -20, 20, 60, 120]) {
			expect(holds(carried, x, -3)).toBe(true);
			expect(holds(carried, x, 3)).toBe(false);
		}
		expect(Math.abs(sizeOf(carried) - sizeOf(north)) / SQUARE_KM).toBeLessThan(SNAP_KM * STEP_KM);
	});

	it('stays on a river past the mouth of a stream that joins it', () => {
		// A stream from the north-west meets the river at the origin; the border was painted west of the river, on the stream's side.
		const stream = river([-173, -100], [0, 0]);
		const carried = snapped(westOf([-20, -500], [-20, 500]), [MAIN, stream]);
		const border = carried
			.flat()
			.filter(({ x, y }) => x > -3_000 && Math.abs(y * QUANTUM_M) < 400 * KM);
		expect(border.length).toBeGreaterThan(300);
		expect(border.every(({ x }) => x === 0)).toBe(true);
		// The ground between the stream and the river is as much the west's as the ground beyond the stream.
		for (const [x, y] of [
			[-10, -20],
			[-40, -10],
			[-60, -50],
			[-5, 30],
		] as const) {
			expect(holds(carried, x, y)).toBe(true);
		}
	});

	it('follows a stream down to the river it joins, and the river from there', () => {
		// Painted a little south of the stream as far as the river, then east of the river down to the south.
		const stream = river([-346, -200], [0, 0]);
		const north = outline(
			[-500, -500],
			[500, -500],
			[500, 510],
			[12, 510],
			[12, 12],
			[-340, -185],
			[-500, -280],
		);
		const carried = snapped(north, [MAIN, stream]);
		// Along the stream: the north holds the ground north of it and not the ground south of it.
		for (const along of [0.3, 0.5, 0.7, 0.9]) {
			const x = -346 * (1 - along);
			const y = -200 * (1 - along);
			expect(holds(carried, x + 3, y - 5)).toBe(true);
			expect(holds(carried, x - 3, y + 5)).toBe(false);
		}
		// Along the river below the stream's mouth: the east bank and not the west.
		for (const y of [60, 200, 400]) {
			expect(holds(carried, 2, y)).toBe(true);
			expect(holds(carried, -2, y)).toBe(false);
		}
	});

	it('is drawn the less toward a river the nearer its source, and not at all above it', () => {
		const fromSource = river([0, 0], [0, 600]);
		const carried = snapped(westOf([15, -500], [15, 500]), [fromSource]);
		// Well down the river the border is on it.
		expect(holds(carried, 2, 300)).toBe(false);
		expect(holds(carried, -2, 300)).toBe(true);
		// Above the source it is where it was painted.
		expect(holds(carried, 13, -100)).toBe(true);
		expect(holds(carried, 17, -100)).toBe(false);
		// Just below the source it has not yet reached the water.
		const fade = SNAP_KM * SNAP.sourceFadeOfSnap;
		expect(holds(carried, 3, fade * 0.25)).toBe(true);
	});

	it('goes straight between two arms of one river, not the long way round', () => {
		// A river that runs south, turns and comes back north, its arms 50 km apart; the border lies across both.
		const there = Array.from({ length: 151 }, (_, i): Point => [-25, -300 + i * STEP_KM]);
		const back = Array.from({ length: 151 }, (_, i): Point => [25, 0 - i * STEP_KM]);
		const bend = courseThrough([...there, [0, 20], ...back]);
		const north = outline([-500, -500], [500, -500], [500, -150], [-500, -150]);
		const carried = snapped(north, [bend]);
		expect(holds(carried, 0, -152)).toBe(true);
		expect(holds(carried, 0, -148)).toBe(false);
		// Nothing south of the line has become the north's: the border did not go round the bend.
		expect(holds(carried, -24, -60)).toBe(false);
		expect(holds(carried, 24, -60)).toBe(false);
		expect(holds(carried, 0, 10)).toBe(false);
	});

	it('is not thrown from side to side between two watercourses that both draw it', () => {
		// Two rivers 100 km apart, and a border painted between them that wanders across the middle.
		const east = river([100, -600], [100, 600]);
		const carried = snapped(
			westOf([47, -500], [53, -300], [47, -100], [53, 100], [47, 300], [53, 500]),
			[MAIN, east],
		);
		const border = easternEdge(carried, -400, 400);
		expect(border.length).toBeGreaterThan(100);
		expect(steepestSwing(border)).toBeLessThan(STEEPEST_SWING);
		// Midway between the two it stays where it was painted.
		for (const y of [-200, 0, 200]) {
			expect(holds(carried, 48, y)).toBe(true);
			expect(holds(carried, 52, y)).toBe(false);
		}
		// Each river draws it the more the nearer it was painted, and neither takes it.
		expect(holds(carried, 30, -100)).toBe(false);
		expect(holds(carried, 70, 100)).toBe(true);
		for (const { x } of border) {
			expect(x).toBeGreaterThan(5);
			expect(x).toBeLessThan(95);
		}
	});

	it('passes the head of a stream beside a river without a notch', () => {
		// A stream rises 90 km east of the river; the border was painted between them, within the
		// stream's snap distance and beyond the river's.
		const stream = river([90, 0], [90, 600]);
		const carried = snapped(westOf([55, -500], [55, 500]), [MAIN, stream]);
		expect(steepestSwing(easternEdge(carried, -200, 200))).toBeLessThan(STEEPEST_SWING);
		// Above the stream's source only the river draws it; well below, it runs along the stream.
		expect(holds(carried, 15, -100)).toBe(true);
		expect(holds(carried, 20, -100)).toBe(false);
		expect(holds(carried, 88, 200)).toBe(true);
		expect(holds(carried, 92, 200)).toBe(false);
	});

	it('leaves no slit where it runs back along the water', () => {
		// The painted edge reaches the river, runs back north beside it, and leaves again.
		const painted = westOf([10, -500], [10, 100], [-10, 100], [-10, -100], [200, -100], [200, 500]);
		const carried = snapped(painted, [MAIN]);
		for (const ring of carried) expect(Math.abs(area(ring)) / SQUARE_KM).toBeGreaterThan(SNAP_KM);
		expect(carried.every((ring) => area(ring) > 0)).toBe(true);
	});
});

describe('the territories either side of a border', () => {
	/**
	 * The ground well inside the two outlines' own outer edges, which are carried toward the
	 * water as any edge is: what lies between the two is told here.
	 */
	const BETWEEN = outline([-400, -400], [400, -400], [400, 400], [-400, 400]);
	/** How much ground two outlines hold twice over, and how much between them neither holds. */
	function parted(west: Paths64, east: Paths64) {
		const twice = sizeOf(intersect(west, east, FillRule.NonZero));
		const neither = sizeOf(
			difference(BETWEEN, union(west, east, FillRule.NonZero), FillRule.NonZero),
		);
		return { twice: twice / SQUARE_KM, neither: neither / SQUARE_KM };
	}
	/** Outlines are in whole coordinate units: what one rounds this way and the other that, along a border this long. */
	const ROUNDING = (1_500 * QUANTUM_M) / KM;

	it('carry it alike: nothing opens between them and nothing is held twice', () => {
		const line: Point[] = [
			[12, -500],
			[-18, -260],
			[25, -120],
			[70, -40],
			[160, 60],
			[30, 220],
			[-14, 500],
		];
		const swinging = river([0, -600], [0, 600], 14);
		const index = courseIndex([swinging], VIEW);
		const west = snapOutline(westOf(...line), index, VIEW);
		const east = snapOutline(eastOf(...line), index, VIEW);
		const { twice, neither } = parted(west, east);
		expect(twice).toBeLessThan(ROUNDING);
		expect(neither).toBeLessThan(ROUNDING);
	});

	it('carry it alike between two rivers that both draw it', () => {
		const line: Point[] = [
			[47, -500],
			[58, -300],
			[41, -100],
			[53, 100],
			[35, 300],
			[52, 500],
		];
		const index = courseIndex([MAIN, river([100, -600], [100, 600], 6)], VIEW);
		const west = snapOutline(westOf(...line), index, VIEW);
		const east = snapOutline(eastOf(...line), index, VIEW);
		const { twice, neither } = parted(west, east);
		expect(twice).toBeLessThan(ROUNDING);
		expect(neither).toBeLessThan(ROUNDING);
	});

	it('carry it alike onto one of two rivers that both run within the snap distance of it', () => {
		// Two rivers 30 km apart, and a border painted between them: midway, and nearer the west one.
		const index = courseIndex([MAIN, river([30, -600], [30, 600])], VIEW);
		for (const x of [15, 10, 22]) {
			const line: Point[] = [
				[x, -500],
				[x, 500],
			];
			const west = snapOutline(westOf(...line), index, VIEW);
			const east = snapOutline(eastOf(...line), index, VIEW);
			const { twice, neither } = parted(west, east);
			expect(twice).toBeLessThan(ROUNDING);
			expect(neither).toBeLessThan(ROUNDING);
		}
	});

	it('carry it onto the very same points of the water, where it crosses midway between two rivers', () => {
		// Each outline divides the border's edges itself, and a place on the water halfway
		// between two of a river's points is rounded to one of them: the two must agree to the
		// last bit, or one takes the river's next point and the other does not.
		const index = courseIndex([MAIN, river([79, -600], [79, 600])], VIEW);
		const line: Point[] = [
			[39.5, -500],
			[78, -405],
			[-6, -87],
			[59, 130],
			[78, 164],
			[39.5, 500],
		];
		const west = snapOutline(westOf(...line), index, VIEW);
		const east = snapOutline(eastOf(...line), index, VIEW);
		const twice = intersect(intersect(west, east, FillRule.NonZero), BETWEEN, FillRule.NonZero);
		expect(sizeOf(twice) / SQUARE_KM).toBeLessThan(ROUNDING);
		expect(parted(west, east).neither).toBeLessThan(ROUNDING);
	});

	it('leave no hole where three meet at a stream’s mouth, and none of it to the wrong one', () => {
		// A stream from the north-east joins the river at the origin. The west was painted a
		// little east of the river and only as far north as 150 km; the wedge between the river
		// and the stream, and the ground south-east of the stream, were painted a little off it.
		const index = courseIndex([MAIN, river([300, -300], [0, 0])], VIEW);
		const west = snapOutline(
			outline([-500, -150], [8, -150], [8, 5], [8, 500], [-500, 500]),
			index,
			VIEW,
		);
		const wedge = snapOutline(
			outline([8, -500], [500, -500], [500, -294], [306, -294], [8, 5]),
			index,
			VIEW,
		);
		const southEast = snapOutline(
			outline([8, 5], [306, -294], [500, -294], [500, 500], [8, 500]),
			index,
			VIEW,
		);
		const near = outline([-120, -120], [200, -120], [200, 120], [-120, 120]);
		const held = [west, wedge, southEast].reduce((all, each) => union(all, each, FillRule.NonZero));
		const twice = [
			[west, wedge],
			[west, southEast],
			[wedge, southEast],
		].reduce(
			(sum, [one = [], other = []]) =>
				sum + sizeOf(intersect(intersect(one, other, FillRule.NonZero), near, FillRule.NonZero)),
			0,
		);
		expect(sizeOf(difference(near, held, FillRule.NonZero)) / SQUARE_KM).toBeLessThan(ROUNDING);
		expect(twice / SQUARE_KM).toBeLessThan(ROUNDING);
		// The ground between the river and the stream, near where they meet, is the wedge's.
		const between = outline([0, 0], [0, -100], [100, -100]);
		const inWedge = sizeOf(intersect(between, wedge, FillRule.NonZero)) / SQUARE_KM;
		expect(inWedge).toBeGreaterThan(sizeOf(between) / SQUARE_KM - ROUNDING);
		expect(sizeOf(intersect(between, southEast, FillRule.NonZero)) / SQUARE_KM).toBeLessThan(
			ROUNDING,
		);
	});

	it('carry it alike between two rivers, however near they run and however the border was painted', () => {
		// Where the two outlines stop sharing the border, at its ends, each turns its own way and
		// carries what lies near there by itself: what three territories make of that is the
		// junction's test. Along the border they share, they carry it alike.
		const bend = fc.record({
			x: fc.integer({ min: -20, max: 110 }),
			y: fc.integer({ min: -420, max: 420 }),
		});
		fc.assert(
			fc.property(
				fc.integer({ min: 6, max: 90 }),
				fc.integer({ min: 0, max: 10 }),
				fc.array(bend, { minLength: 1, maxLength: 5 }),
				(apart, swing, bends) => {
					const line: Point[] = [
						[apart * HALF_OF, -500],
						...bends.sort((a, b) => a.y - b.y).map(({ x, y }): Point => [x, y]),
						[apart * HALF_OF, 500],
					];
					const index = courseIndex(
						[river([0, -600], [0, 600], swing), river([apart, -600], [apart, 600], swing)],
						VIEW,
					);
					const west = snapOutline(westOf(...line), index, VIEW);
					const east = snapOutline(eastOf(...line), index, VIEW);
					const twice = intersect(
						intersect(west, east, FillRule.NonZero),
						BETWEEN,
						FillRule.NonZero,
					);
					expect(sizeOf(twice) / SQUARE_KM).toBeLessThan(ROUNDING);
					expect(parted(west, east).neither).toBeLessThan(ROUNDING);
				},
			),
			{ numRuns: 60 },
		);
	});

	it('still part the ground between them, however the border was painted and however the river runs', () => {
		const bend = fc.record({
			x: fc.integer({ min: -200, max: 200 }),
			y: fc.integer({ min: -420, max: 420 }),
		});
		fc.assert(
			fc.property(
				fc.array(bend, { minLength: 1, maxLength: 6 }),
				fc.integer({ min: 0, max: 30 }),
				fc.integer({ min: -150, max: 150 }),
				(bends, swing, lean) => {
					const line: Point[] = [
						[0, -500],
						...bends.sort((a, b) => a.y - b.y).map(({ x, y }): Point => [x, y]),
						[0, 500],
					];
					const index = courseIndex([river([lean, -600], [-lean, 600], swing)], VIEW);
					const west = snapOutline(westOf(...line), index, VIEW);
					const east = snapOutline(eastOf(...line), index, VIEW);
					const { twice, neither } = parted(west, east);
					expect(twice).toBeLessThan(ROUNDING);
					expect(neither).toBeLessThan(ROUNDING);
				},
			),
			{ numRuns: 60 },
		);
	});
});

describe('the water by place', () => {
	const index = courseIndex([river([0, 0], [0, 600])], VIEW);

	it('finds the nearest point of a course that runs beside a point, and how far down it that lies', () => {
		const [hit] = index.near(30 * KM, 251 * KM, 50 * KM);
		expect(hit).toMatchObject({ course: 0, x: 0, y: 251 * KM, distance: 30 * KM, down: 251 * KM });
		expect(hit?.at).toBeCloseTo(125.5);
		expect(index.near(60 * KM, 251 * KM, 50 * KM)).toEqual([]);
	});

	it('counts no course that only ends near a point', () => {
		expect(index.near(10 * KM, -20 * KM, 50 * KM)).toEqual([]);
		expect(index.near(10 * KM, 620 * KM, 50 * KM)).toEqual([]);
		// The water's end is as near as any of it, for telling how far off the water lies.
		expect(index.distance(0, -20 * KM, 50 * KM)).toBe(20 * KM);
		expect(index.distance(0, -80 * KM, 50 * KM)).toBe(50 * KM);
	});
});
