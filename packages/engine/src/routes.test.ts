import {
	type OverlandProfile,
	routeGenerator,
	terrainGenerator,
	watercourseGenerator,
} from '@map/packs';
import { hashString } from '@map/shared';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
	findWay,
	pulledTo,
	ROUTES,
	reachingVias,
	type Way,
	type WayGround,
	type WayView,
	wanderReachM,
} from './routes';
import type { GroundReader } from './terrain/heightfield';
import type { Watercourse } from './terrain/watercourses';
import { FRAME, METERS_PER_MM } from './test-fixtures';

const KM = 1_000;
const HALF_WORLD_M = 2_000 * KM;
const view: WayView = {
	stepM: routeGenerator.stepMm * METERS_PER_MM,
	leastCorridorM: routeGenerator.leastCorridorMm * METERS_PER_MM,
	straightenWithin: routeGenerator.straightenWithin,
	roundM: routeGenerator.roundMm * METERS_PER_MM,
	roundPoints: routeGenerator.roundPoints,
	roundPastM: routeGenerator.roundPastMm * METERS_PER_MM,
	easeM: routeGenerator.easeMm * METERS_PER_MM,
	brookM: routeGenerator.brookMm * METERS_PER_MM,
	wanderM: routeGenerator.wanderMm * METERS_PER_MM,
	wanderWavelengthM: routeGenerator.wanderWavelengthMm * METERS_PER_MM,
	wanderBends: routeGenerator.wanderBends,
	wanderSeed: hashString('route/wander', FRAME.seed),
	cellM: terrainGenerator.cellMm * METERS_PER_MM,
	metersPerMm: METERS_PER_MM,
	extent: { minX: -HALF_WORLD_M, minY: -HALF_WORLD_M, maxX: HALF_WORLD_M, maxY: HALF_WORLD_M },
};
/** The same, with no wander: the way as it was found and rounded. */
const still: WayView = { ...view, wanderM: 0 };
/** The farthest the wander swings a point along either axis: each bend half as far as the last. */
const SWING_MOST_M = Array.from(
	{ length: view.wanderBends },
	(_, bend) => view.wanderM / 2 ** bend,
).reduce((sum, share) => sum + share, 0);
/** How far a wandering way keeps from water, and over how long it eases into its wander. */
const CLEAR_M = view.stepM * ROUTES.wanderClearOfStep;
const EASE_M = view.wanderWavelengthM * ROUTES.wanderEaseOfWavelength;
/** A bend drawn with a few degrees of turn from one stretch to the next reads as a curve. */
const GRADUAL_TURN_DEG = 6;
function profileOf(id: string): OverlandProfile {
	const profile = routeGenerator.profiles[id];
	if (profile?.over !== 'land') throw new Error(`no routing profile over land is called ${id}`);
	return profile;
}
const road = profileOf('road');
const trail = profileOf('trail');
/** Ground this many cells inland is land, to a reader of the shore. */
const INLAND = 10;
const LEVEL_M = 100;

/** Level land everywhere. */
const plain: GroundReader = { heightAt: () => LEVEL_M, inlandAt: () => INLAND };

const RIDGE_HALF_M = 30 * KM;
const RIDGE_M = 3_000;
const PASS_Y = 70 * KM;
const PASS_HALF_M = 15 * KM;
const PASS_DEPTH = 0.92;
/** A ridge running north and south along x = 0, with a pass through it well south of the middle. */
const ridge: GroundReader = {
	heightAt: (x, y) => {
		const across = Math.max(0, 1 - Math.abs(x) / RIDGE_HALF_M);
		const notch = Math.max(0, 1 - Math.abs(y - PASS_Y) / PASS_HALF_M) * PASS_DEPTH;
		return LEVEL_M + RIDGE_M * across * (1 - notch);
	},
	inlandAt: () => INLAND,
};

const LAKE_M = 30 * KM;
/** Level land with a round lake at the middle. */
const lake: GroundReader = {
	heightAt: (x, y) => (Math.sqrt(x * x + y * y) < LAKE_M ? 0 : LEVEL_M),
	inlandAt: (x, y) => (Math.sqrt(x * x + y * y) < LAKE_M ? -1 : INLAND),
};

const RIVER_STEP_M = 2 * KM;
const WIDE_M = 3_000;
const NARROW_M = 400;
const FORD_Y = 60 * KM;
const FORD_HALF_M = 10 * KM;
const RIVER_FROM_Y = -400 * KM;
const RIVER_TO_Y = 400 * KM;
/**
 * A river running south, wide but for a narrow stretch south of the middle. Along x = 0 it
 * lies on the lattice a way is searched through, its every point on a line of it.
 */
function river(narrowAt: number | null = FORD_Y, x = 0, wideM = WIDE_M): Watercourse {
	const count = Math.round((RIVER_TO_Y - RIVER_FROM_Y) / RIVER_STEP_M) + 1;
	const course = new Float64Array(count * 2);
	const halves = new Float64Array(count);
	for (let k = 0; k < count; k++) {
		const y = RIVER_FROM_Y + k * RIVER_STEP_M;
		course[k * 2] = x;
		course[k * 2 + 1] = y;
		const narrow = narrowAt !== null && Math.abs(y - narrowAt) <= FORD_HALF_M;
		halves[k] = (narrow ? NARROW_M : wideM) / 2;
	}
	const level = new Float64Array(count);
	return { course, halves, levels: level, beds: level, drops: level };
}

function stroke(...points: [number, number][]): Float64Array {
	return Float64Array.from(points.flat());
}

function way(
	drawn: Float64Array,
	corridorM: number,
	ground: GroundReader,
	courses: Watercourse[] = [],
	profile = road,
	by = view,
): Way {
	const found = findWay(drawn, corridorM, ground, courses, profile, by);
	if (!found) throw new Error('no way was found');
	return found;
}

const pointsOf = ({ points }: Way) =>
	Array.from({ length: points.length / 2 }, (_, k) => ({
		x: points[k * 2] ?? 0,
		y: points[k * 2 + 1] ?? 0,
	}));
const lengthOf = (found: Way) => {
	const points = pointsOf(found);
	return points.slice(1).reduce((sum, p, k) => {
		const q = points[k] ?? p;
		return sum + Math.hypot(p.x - q.x, p.y - q.y);
	}, 0);
};
/** How far a point lies from a stroke. */
function fromStroke(drawn: Float64Array, x: number, y: number): number {
	let nearest = Number.POSITIVE_INFINITY;
	for (let k = 0; k + 3 < drawn.length; k += 2) {
		const ax = drawn[k] ?? 0;
		const ay = drawn[k + 1] ?? 0;
		const bx = drawn[k + 2] ?? 0;
		const by = drawn[k + 3] ?? 0;
		const lengthSquared = (bx - ax) ** 2 + (by - ay) ** 2;
		const t =
			lengthSquared > 0
				? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / lengthSquared))
				: 0;
		nearest = Math.min(nearest, Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t));
	}
	return nearest;
}

/** How far a way runs over a lake or the sea. */
function afloatOf(found: Way): number {
	const points = pointsOf(found);
	return points.slice(1).reduce((sum, p, k) => {
		const q = points[k] ?? p;
		return found.afloat[k] === 1 ? sum + Math.hypot(p.x - q.x, p.y - q.y) : sum;
	}, 0);
}

/** The sharpest turn from one stretch of a way to the next, in degrees. */
function sharpestTurnDeg(found: Way): number {
	const points = pointsOf(found);
	let sharpest = 0;
	for (let k = 1; k + 1 < points.length; k++) {
		const a = points[k - 1] ?? { x: 0, y: 0 };
		const b = points[k] ?? { x: 0, y: 0 };
		const c = points[k + 1] ?? { x: 0, y: 0 };
		const [inX, inY, outX, outY] = [b.x - a.x, b.y - a.y, c.x - b.x, c.y - b.y];
		if (Math.hypot(inX, inY) === 0 || Math.hypot(outX, outY) === 0) continue;
		const turn = Math.atan2(Math.abs(inX * outY - inY * outX), inX * outX + inY * outY);
		sharpest = Math.max(sharpest, (turn * 180) / Math.PI);
	}
	return sharpest;
}

const WEST: [number, number] = [-150 * KM, 0];
const EAST: [number, number] = [150 * KM, 0];
const ACROSS_M = 300 * KM;
const WIDE_CORRIDOR_M = 100 * KM;
const TIGHT_CORRIDOR_M = 12 * KM;

describe('a way over level ground', () => {
	it('is found straight from the first point of its stroke to the last', () => {
		const found = way(stroke(WEST, EAST), WIDE_CORRIDOR_M, plain, [], road, still);
		const points = pointsOf(found);
		expect(points[0]).toEqual({ x: WEST[0], y: WEST[1] });
		expect(points.at(-1)).toEqual({ x: EAST[0], y: EAST[1] });
		for (const { y } of points) expect(Math.abs(y)).toBeLessThan(1);
		expect(lengthOf(found)).toBeCloseTo(ACROSS_M, 0);
		expect(found.crossings).toEqual([]);
		expect(found.afloat.every((flag) => flag === 0)).toBe(true);
	});

	it('is found straight at any heading, not only along the lattice', () => {
		const to: [number, number] = [137 * KM, 61 * KM];
		const found = way(stroke(WEST, to), WIDE_CORRIDOR_M, plain, [], road, still);
		const straight = Math.hypot(to[0] - WEST[0], to[1] - WEST[1]);
		expect(lengthOf(found) / straight).toBeLessThan(1.001);
		for (const { x, y } of pointsOf(found)) {
			expect(fromStroke(stroke(WEST, to), x, y)).toBeLessThan(view.stepM / 10);
		}
	});

	it('is drawn through points no farther apart than the lattice’s, so it can follow the ground it is lifted by', () => {
		const points = pointsOf(way(stroke(WEST, EAST), WIDE_CORRIDOR_M, plain));
		for (let k = 1; k < points.length; k++) {
			const a = points[k - 1] ?? { x: 0, y: 0 };
			const b = points[k] ?? { x: 0, y: 0 };
			expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThanOrEqual(view.stepM + 1e-6);
		}
	});

	it('keeps to the bends of its stroke where they lie farther apart than its reach', () => {
		const bend: [number, number] = [0, 120 * KM];
		const drawn = stroke(WEST, bend, EAST);
		const found = way(drawn, TIGHT_CORRIDOR_M, plain, [], road, still);
		const farthest = Math.max(...pointsOf(found).map(({ y }) => y));
		// It cuts the corner as far as its reach allows, and rounds what is left of it: pressed
		// against the edge of its reach, it still turns gradually.
		expect(farthest).toBeGreaterThan(bend[1] - TIGHT_CORRIDOR_M - view.roundM);
		expect(farthest).toBeLessThan(bend[1]);
		expect(lengthOf(found)).toBeLessThan(lengthOf({ points: drawn } as Way));
		expect(sharpestTurnDeg(found)).toBeLessThan(GRADUAL_TURN_DEG);
	});

	it('has no way for a stroke of one point, and a straight one for a stroke beyond the world', () => {
		expect(findWay(stroke(WEST), WIDE_CORRIDOR_M, plain, [], road, view)).toBeUndefined();
		const beyond: [number, number] = [HALF_WORLD_M + 50 * KM, 0];
		const out = way(stroke([HALF_WORLD_M - 20 * KM, 0], beyond), WIDE_CORRIDOR_M, plain);
		expect(pointsOf(out).at(-1)).toEqual({ x: beyond[0], y: beyond[1] });
	});
});

describe('a way through points it must pass (D10)', () => {
	/** How near a way comes to a point. */
	const nearest = (found: Way, [x, y]: [number, number]) =>
		Math.min(...pointsOf(found).map((p) => Math.hypot(p.x - x, p.y - y)));
	/** A rounded corner passes its point no farther off than its curve's reach allows. */
	const PASSES_WITHIN_M = view.roundM;
	const FAR_OFF: [number, number] = [0, 180 * KM];

	it('passes a point dragged far beyond its band, and still turns gradually', () => {
		const vias = Float64Array.from(FAR_OFF);
		const plainWay = way(stroke(WEST, EAST), TIGHT_CORRIDOR_M, plain, [], road, still);
		const found = findWay(stroke(WEST, EAST), TIGHT_CORRIDOR_M, plain, [], road, still, vias);
		if (!found) throw new Error('no way was found');
		expect(nearest(plainWay, FAR_OFF)).toBeGreaterThan(FAR_OFF[1] / 2);
		expect(nearest(found, FAR_OFF)).toBeLessThan(PASSES_WITHIN_M);
		const points = pointsOf(found);
		expect(points[0]).toEqual({ x: WEST[0], y: WEST[1] });
		expect(points.at(-1)).toEqual({ x: EAST[0], y: EAST[1] });
	});

	it('passes each of several points in the order given, and wanders between them', () => {
		const first: [number, number] = [-60 * KM, -90 * KM];
		const second: [number, number] = [70 * KM, 80 * KM];
		const found = findWay(
			stroke(WEST, EAST),
			TIGHT_CORRIDOR_M,
			plain,
			[],
			road,
			view,
			Float64Array.from([...first, ...second]),
		);
		if (!found) throw new Error('no way was found');
		const points = pointsOf(found);
		const at = (target: [number, number]) => {
			let best = 0;
			points.forEach((p, k) => {
				const q = points[best] ?? p;
				if (
					Math.hypot(p.x - target[0], p.y - target[1]) <
					Math.hypot(q.x - target[0], q.y - target[1])
				)
					best = k;
			});
			return best;
		};
		expect(nearest(found, first)).toBeLessThan(PASSES_WITHIN_M);
		expect(nearest(found, second)).toBeLessThan(PASSES_WITHIN_M);
		expect(at(first)).toBeLessThan(at(second));
	});

	it('reaches each point from the stroke, out and back, so the room the way has takes it in', () => {
		const reaching = reachingVias(stroke(WEST, EAST), Float64Array.from(FAR_OFF));
		expect(fromStroke(reaching, ...FAR_OFF)).toBe(0);
		expect(reaching.slice(0, 2)).toEqual(Float64Array.from(WEST));
		expect(reaching.slice(-2)).toEqual(Float64Array.from(EAST));
	});

	it('has no two points so near each other that a line’s joins would show, but where it must pass both', () => {
		const leastM = view.stepM * ROUTES.leastSpacingOfStep;
		for (const bendY of [40 * KM, 75 * KM, 110 * KM]) {
			const vias = stroke([0, bendY]);
			const found = findWay(stroke(WEST, EAST), TIGHT_CORRIDOR_M, plain, [], road, view, vias);
			const points = found ? pointsOf(found) : [];
			expect(points.length).toBeGreaterThan(2);
			points.slice(1).forEach((point, k) => {
				const before = points[k] ?? point;
				expect(Math.hypot(point.x - before.x, point.y - before.y)).toBeGreaterThan(leastM / 2);
			});
		}
	});

	it('passes any points given, keeps its ends, and comes out the same every time', () => {
		const coordinate = fc.integer({ min: -250, max: 250 }).map((km) => km * KM);
		fc.assert(
			fc.property(
				fc.array(fc.tuple(coordinate, coordinate), { minLength: 1, maxLength: 3 }),
				fc.boolean(),
				(points, wet) => {
					const vias = Float64Array.from(points.flat());
					const courses = wet ? [river()] : [];
					const found = findWay(
						stroke(WEST, EAST),
						TIGHT_CORRIDOR_M,
						plain,
						courses,
						road,
						view,
						vias,
					);
					if (!found) throw new Error('no way was found');
					const along = pointsOf(found);
					expect(along[0]).toEqual({ x: WEST[0], y: WEST[1] });
					expect(along.at(-1)).toEqual({ x: EAST[0], y: EAST[1] });
					for (const point of points) expect(nearest(found, point)).toBeLessThan(PASSES_WITHIN_M);
					expect(
						findWay(stroke(WEST, EAST), TIGHT_CORRIDOR_M, plain, courses, road, view, vias),
					).toEqual(found);
				},
			),
			{ numRuns: 20 },
		);
	});
});

describe('a stroke drawn over to points its way must pass', () => {
	const LONG = stroke(...Array.from({ length: 21 }, (_, k): [number, number] => [k * 10 * KM, 0]));
	const pointsOf = (line: Float64Array) =>
		Array.from({ length: line.length / 2 }, (_, k) => [line[k * 2], line[k * 2 + 1]]);

	it('slopes over to each from either side, and is the stroke it was elsewhere', () => {
		const pulled = pointsOf(pulledTo(LONG, Float64Array.of(100 * KM, 10 * KM)));
		expect(pulled).toContainEqual([100 * KM, 10 * KM]);
		const between = pulled.filter(([x = 0]) => Math.abs(x - 100 * KM) < 10 * KM * ROUTES.pullSlope);
		expect(between).toEqual([[100 * KM, 10 * KM]]);
		expect(pulled.filter(([, y]) => y === 0)).toHaveLength(21 - 5);
	});

	it('keeps its ends, and is the very stroke with no point to pass', () => {
		const pulled = pointsOf(pulledTo(LONG, Float64Array.of(100 * KM, 90 * KM)));
		expect(pulled).toEqual([
			[0, 0],
			[100 * KM, 90 * KM],
			[200 * KM, 0],
		]);
		expect(pulledTo(LONG, new Float64Array())).toBe(LONG);
	});
});

describe('a way that wanders', () => {
	/** How far a way strays across a line along x = 0 at its farthest. */
	const across = (found: Way) => Math.max(...pointsOf(found).map(({ y }) => Math.abs(y)));
	const VALLEY_GRADE = 0.3;
	/** Level ground but for a valley along y = 0, its sides rising steeply away from its floor. */
	const valley: GroundReader = {
		heightAt: (_x, y) => LEVEL_M + Math.abs(y) * VALLEY_GRADE,
		inlandAt: () => INLAND,
	};

	it('wanders aside on level ground, no farther than its swing reaches, from ends that stay where they were drawn', () => {
		const found = way(stroke(WEST, EAST), WIDE_CORRIDOR_M, plain);
		const points = pointsOf(found);
		expect(points[0]).toEqual({ x: WEST[0], y: WEST[1] });
		expect(points.at(-1)).toEqual({ x: EAST[0], y: EAST[1] });
		expect(across(found)).toBeGreaterThan(view.wanderM / 4);
		expect(across(found)).toBeLessThanOrEqual(SWING_MOST_M);
	});

	it('wanders alike where two ways run over the same ground: the swing belongs to the world', () => {
		const long = way(stroke(WEST, EAST), WIDE_CORRIDOR_M, plain);
		const SHORT_HALF_M = 100 * KM;
		const short = way(stroke([-SHORT_HALF_M, 0], [SHORT_HALF_M, 0]), WIDE_CORRIDOR_M, plain);
		// Both have eased into their full swing here, as far from their ends as they wander.
		const free = pointsOf(short).filter(
			({ x }) => Math.abs(x) < SHORT_HALF_M - EASE_M - SWING_MOST_M,
		);
		expect(free.length).toBeGreaterThan(0);
		for (const { x, y } of free)
			expect(fromStroke(long.points, x, y)).toBeLessThan(view.stepM / 10);
	});

	it('keeps to the floor of a valley, where a swing across it would climb', () => {
		const onFloor = way(stroke(WEST, EAST), WIDE_CORRIDOR_M, valley);
		const onPlain = way(stroke(WEST, EAST), WIDE_CORRIDOR_M, plain);
		expect(across(onFloor)).toBeLessThan(across(onPlain) / 4);
	});

	// A river as wide as the widest, and one wider than a wandering way keeps clear of water.
	it.each([WIDE_M, 8 * KM])(
		'keeps clear of the bank of a river %d m wide that it runs beside, and crosses none the way as found does not',
		(wideM) => {
			// Drawn just outside the water it keeps clear of: any swing toward the river must be held.
			const OUTSIDE_CLEAR_M = 1 * KM;
			const besideM = wideM / 2 + CLEAR_M + OUTSIDE_CLEAR_M;
			const beside = stroke([-besideM, -150 * KM], [-besideM, 150 * KM]);
			const found = way(beside, WIDE_CORRIDOR_M, plain, [river(null, 0, wideM)]);
			expect(found.crossings).toEqual([]);
			const points = pointsOf(found);
			expect(Math.max(...points.map(({ x }) => Math.abs(x + besideM)))).toBeGreaterThan(
				view.wanderM / 4,
			);
			for (const { x } of points) expect(Math.abs(x)).toBeGreaterThanOrEqual(CLEAR_M + wideM / 2);
		},
	);

	it('reads water as far out as the bank of the widest river can lie from where it wanders', () => {
		const widestM =
			watercourseGenerator.widestMm * (1 + watercourseGenerator.widthVariation) * METERS_PER_MM;
		expect(wanderReachM(view)).toBeGreaterThanOrEqual(CLEAR_M + widestM / 2);
	});

	it('crosses a river where the way as found crosses it, straight across', () => {
		const found = way(stroke(WEST, EAST), WIDE_CORRIDOR_M, plain, [river()]);
		const unswung = way(stroke(WEST, EAST), WIDE_CORRIDOR_M, plain, [river()], road, still);
		expect(found.crossings).toHaveLength(1);
		const [crossing] = found.crossings;
		const [before] = unswung.crossings;
		expect(crossing?.widthM).toBe(before?.widthM);
		expect(Math.abs((crossing?.y ?? 0) - (before?.y ?? 0))).toBeLessThan(view.stepM);
	});
});

describe('a way through high ground', () => {
	const highest = (found: Way) =>
		Math.max(...pointsOf(found).map(({ x, y }) => ridge.heightAt(x, y)));
	const crossesAt = (found: Way) => {
		const points = pointsOf(found);
		const over = points.findIndex(({ x }) => x >= 0);
		return points[over]?.y ?? Number.NaN;
	};

	it('takes the pass, though it lies well off the straight line', () => {
		const found = way(stroke(WEST, EAST), WIDE_CORRIDOR_M, ridge);
		expect(Math.abs(crossesAt(found) - PASS_Y)).toBeLessThan(PASS_HALF_M);
		expect(highest(found)).toBeLessThan(LEVEL_M + RIDGE_M * (1 - PASS_DEPTH) * 2);
		expect(lengthOf(found)).toBeGreaterThan(ACROSS_M);
	});

	it('climbs straight over where the pass lies out of its reach, and is still found', () => {
		const found = way(stroke(WEST, EAST), TIGHT_CORRIDOR_M, ridge);
		expect(Math.abs(crossesAt(found))).toBeLessThanOrEqual(TIGHT_CORRIDOR_M + view.stepM);
		expect(highest(found)).toBeGreaterThan(LEVEL_M + RIDGE_M / 2);
	});

	it('goes farther round for a road than for a trail, which minds a climb less', () => {
		// Room to reach the pass: the road goes round to it, the trail over the shoulder of the ridge.
		const TO_PASS_M = PASS_Y;
		const byRoad = way(stroke(WEST, EAST), TO_PASS_M, ridge, [], road);
		const byTrail = way(stroke(WEST, EAST), TO_PASS_M, ridge, [], trail);
		expect(highest(byTrail)).toBeGreaterThan(highest(byRoad));
		expect(lengthOf(byTrail)).toBeLessThan(lengthOf(byRoad));
	});

	it('rounds its bends without climbing higher than the way as found: never over the shoulder of a pass', () => {
		const rounded = way(stroke(WEST, EAST), WIDE_CORRIDOR_M, ridge, [], road, still);
		const unrounded = way(stroke(WEST, EAST), WIDE_CORRIDOR_M, ridge, [], road, {
			...still,
			roundM: 0,
		});
		// Easing the whole way may lift it a little, by far less than a shoulder stands over its pass.
		const EASED_SHARE = 1.02;
		expect(highest(rounded)).toBeLessThanOrEqual(highest(unrounded) * EASED_SHARE);
	});

	it('turns gradually: no stretch turns from the one before by more than a few degrees', () => {
		const found = way(stroke(WEST, EAST), WIDE_CORRIDOR_M, ridge, [], road, still);
		expect(sharpestTurnDeg(found)).toBeLessThan(GRADUAL_TURN_DEG);
	});
});

describe('a way and what grows on the land', () => {
	const WOOD_HALF_M = 40 * KM;
	/** Level land with a square wood in the middle of the way. */
	const wooded: WayGround = {
		...plain,
		coverAt: (x, y) => (Math.max(Math.abs(x), Math.abs(y)) < WOOD_HALF_M ? 1 : 0),
	};
	/** How many of a way's points lie in the wood, past its edge by more than an eased bend cuts in. */
	const EDGE_M = 10 * KM;
	const through = (found: Way) =>
		pointsOf(found).filter(({ x, y }) => Math.max(Math.abs(x), Math.abs(y)) < WOOD_HALF_M - EDGE_M)
			.length;

	it('goes round a wood where its reach has the room, and through it where it has none', () => {
		const round = way(stroke(WEST, EAST), WIDE_CORRIDOR_M, wooded, [], road, still);
		expect(through(round)).toBe(0);
		const straight = way(stroke(WEST, EAST), TIGHT_CORRIDOR_M, wooded, [], road, still);
		expect(through(straight)).toBeGreaterThan(0);
	});
});

describe('a way and the water', () => {
	// Off the lattice's lines, as a river lies; and on them, where a crossing touches its points.
	it.each([700, 0])(
		'crosses a river %d m east of the lattice’s line once, where the river is narrow',
		(x) => {
			const found = way(stroke(WEST, EAST), WIDE_CORRIDOR_M, plain, [river(FORD_Y, x)]);
			expect(found.crossings).toHaveLength(1);
			const [crossing] = found.crossings;
			expect(crossing?.x).toBeCloseTo(x, 6);
			expect(Math.abs((crossing?.y ?? 0) - FORD_Y)).toBeLessThanOrEqual(FORD_HALF_M + RIVER_STEP_M);
			expect(crossing?.widthM).toBe(NARROW_M);
		},
	);

	it('crosses straight where the river is as wide everywhere', () => {
		const found = way(stroke(WEST, EAST), WIDE_CORRIDOR_M, plain, [river(null)]);
		expect(found.crossings).toHaveLength(1);
		expect(Math.abs(found.crossings[0]?.y ?? Number.NaN)).toBeLessThan(view.stepM);
		expect(found.crossings[0]?.widthM).toBe(WIDE_M);
	});

	// Regression: where easing took one spot of a way into a lake or over a stream beside it, the
	// whole way was left as it was found, every kink of it.
	it('is eased everywhere else where one spot of it runs close beside water', () => {
		const CORNER: [number, number] = [-100 * KM, 60 * KM];
		// A stream that rises just inside the corner and runs away from it: an eased corner would cross it.
		const inside = Array.from({ length: 20 }, (_, k) => [
			CORNER[0] + (1 + k) * RIVER_STEP_M,
			CORNER[1] - (1 + k) * RIVER_STEP_M,
		]);
		const level = new Float64Array(inside.length);
		const stream: Watercourse = {
			course: Float64Array.from(inside.flat()),
			halves: new Float64Array(inside.length).fill(NARROW_M / 2),
			levels: level,
			beds: level,
			drops: level,
		};
		const drawn = stroke([-100 * KM, -60 * KM], CORNER, [20 * KM, 60 * KM], [20 * KM, -60 * KM]);
		const by = { ...still, roundM: 0 };
		const found = way(drawn, TIGHT_CORRIDOR_M, plain, [stream], road, by);
		const raw = way(drawn, TIGHT_CORRIDOR_M, plain, [stream], road, { ...by, easeM: 0 });
		expect(found.crossings).toHaveLength(raw.crossings.length);
		// The far corner, clear of the stream, is a curve.
		const farTurn = (each: Way) => {
			const points = pointsOf(each).filter(({ x }) => x > -40 * KM);
			return Math.max(
				...points.slice(2).map((c, k) => {
					const [a = c, b = c] = points.slice(k, k + 2);
					const turn = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
					return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
				}),
			);
		};
		expect(farTurn(found)).toBeLessThan(farTurn(raw) / 2);
	});

	it('does not cross a river it has no need to cross', () => {
		const alongside = stroke([-40 * KM, -150 * KM], [-40 * KM, 150 * KM]);
		const found = way(alongside, WIDE_CORRIDOR_M, plain, [river()]);
		expect(found.crossings).toEqual([]);
	});

	it('crosses no dry valley: a course is crossed only where it carries water', () => {
		const dry = river();
		dry.halves.fill(0);
		expect(way(stroke(WEST, EAST), WIDE_CORRIDOR_M, plain, [dry]).crossings).toEqual([]);
	});

	it('goes round a lake while there is land within reach to go round on', () => {
		const found = way(stroke(WEST, EAST), WIDE_CORRIDOR_M, lake);
		expect(found.afloat.every((flag) => flag === 0)).toBe(true);
		for (const { x, y } of pointsOf(found)) {
			expect(Math.hypot(x, y)).toBeGreaterThan(LAKE_M - view.stepM);
		}
		expect(lengthOf(found)).toBeGreaterThan(ACROSS_M);
	});

	it('runs over the water where there is no land within reach, and says where', () => {
		const found = way(stroke(WEST, EAST), TIGHT_CORRIDOR_M, lake);
		const points = pointsOf(found);
		const afloat = points.filter((_, k) => found.afloat[k] === 1);
		expect(afloat.length).toBeGreaterThan(0);
		for (const { x, y } of afloat) expect(Math.hypot(x, y)).toBeLessThan(LAKE_M + view.stepM);
		// Over water it runs straight: nothing there makes one way dearer than another.
		for (const { y } of afloat) expect(Math.abs(y)).toBeLessThan(view.stepM);
	});
});

describe('any way', () => {
	const coordinate = fc.integer({ min: -300, max: 300 }).map((km) => km * KM);
	const point = fc.tuple(coordinate, coordinate);
	const drawnStroke = fc.array(point, { minLength: 2, maxLength: 5 }).filter((points) => {
		const [first] = points;
		const last = points.at(-1);
		return (
			first !== undefined &&
			last !== undefined &&
			Math.hypot(first[0] - last[0], first[1] - last[1]) > 20 * KM
		);
	});
	const corridor = fc.integer({ min: 5, max: 80 }).map((km) => km * KM);
	const grounds = [plain, ridge, lake];
	const ground = fc.integer({ min: 0, max: grounds.length - 1 });
	const RUNS = 40;

	it('begins and ends where its stroke does, keeps within reach of it, and comes out the same every time', () => {
		fc.assert(
			fc.property(drawnStroke, corridor, ground, fc.boolean(), (points, corridorM, which, wet) => {
				const drawn = stroke(...points);
				const on = grounds[which] ?? plain;
				const courses = wet ? [river()] : [];
				const found = way(drawn, corridorM, on, courses);
				const along = pointsOf(found);
				expect(along[0]).toEqual({ x: points[0]?.[0], y: points[0]?.[1] });
				expect(along.at(-1)).toEqual({ x: points.at(-1)?.[0], y: points.at(-1)?.[1] });
				const reach = Math.max(corridorM, view.leastCorridorM) + view.stepM + view.roundPastM;
				for (const { x, y } of along) expect(fromStroke(drawn, x, y)).toBeLessThanOrEqual(reach);
				expect(way(drawn, corridorM, on, courses)).toEqual(found);
			}),
			{ numRuns: RUNS },
		);
	});

	it('wanders off the way as found without crossing other water, running farther afloat, or spreading its points', () => {
		fc.assert(
			fc.property(drawnStroke, corridor, ground, fc.boolean(), (points, corridorM, which, wet) => {
				const drawn = stroke(...points);
				const on = grounds[which] ?? plain;
				const courses = wet ? [river()] : [];
				const found = way(drawn, corridorM, on, courses);
				const unswung = way(drawn, corridorM, on, courses, road, still);
				expect(found.crossings).toHaveLength(unswung.crossings.length);
				expect(afloatOf(found)).toBeCloseTo(afloatOf(unswung), 6);
				const along = pointsOf(found);
				for (let k = 1; k < along.length; k++) {
					const a = along[k - 1] ?? { x: 0, y: 0 };
					const b = along[k] ?? { x: 0, y: 0 };
					expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThanOrEqual(view.stepM + 1e-6);
				}
			}),
			{ numRuns: RUNS },
		);
	});

	it('crosses a river between its ends an odd number of times, and one beside them an even number', () => {
		fc.assert(
			fc.property(drawnStroke, corridor, (points, corridorM) => {
				const [first] = points;
				const last = points.at(-1);
				fc.pre(first !== undefined && last !== undefined && first[0] !== 0 && last[0] !== 0);
				const found = way(stroke(...points), corridorM, plain, [river()]);
				const opposite = (first?.[0] ?? 0) < 0 !== (last?.[0] ?? 0) < 0;
				expect(found.crossings.length % 2).toBe(opposite ? 1 : 0);
			}),
			{ numRuns: RUNS },
		);
	});
});

describe('the way of a sea lane', () => {
	const lane = routeGenerator.profiles['sea-lane'];
	if (lane?.over !== 'water') throw new Error('a sea lane runs over water');
	const CAPE_HALF_M = 40 * KM;
	const CAPE_TIP_Y = 60 * KM;
	const CLEAR_CELLS = 5;
	const LANE_CORRIDOR_M = 160 * KM;
	/** Open sea, with a cape reaching south across the middle as far as its tip. */
	const cape: GroundReader = {
		heightAt: (x, y) => (Math.abs(x) < CAPE_HALF_M && y < CAPE_TIP_Y ? LEVEL_M : 0),
		inlandAt: (x, y) => {
			const outX = Math.abs(x) - CAPE_HALF_M;
			const outY = y - CAPE_TIP_Y;
			const out =
				outX > 0 && outY > 0 ? Math.sqrt(outX * outX + outY * outY) : Math.max(outX, outY);
			return Math.min(INLAND, Math.max(-CLEAR_CELLS, -out / view.cellM));
		},
	};
	const from: [number, number] = [-200 * KM, 0];
	const to: [number, number] = [200 * KM, 0];

	it('goes round a cape by the water, and never ashore', () => {
		const way = findWay(stroke(from, to), LANE_CORRIDOR_M, cape, [], lane, view);
		if (!way) throw new Error('no way');
		expect([...way.afloat].slice(0, -1).every((afloat) => afloat === 1)).toBe(true);
		for (let k = 0; k < way.points.length; k += 2) {
			const [x, y] = [way.points[k] ?? 0, way.points[k + 1] ?? 0];
			expect(cape.inlandAt(x, y), `${x}, ${y}`).toBeLessThanOrEqual(0);
		}
	});

	it('stands off a shore it runs along, where there is room to', () => {
		const along = findWay(
			stroke([-200 * KM, CAPE_TIP_Y + view.stepM], [200 * KM, CAPE_TIP_Y + view.stepM]),
			LANE_CORRIDOR_M,
			cape,
			[],
			lane,
			view,
		);
		if (!along) throw new Error('no way');
		let nearest = Number.POSITIVE_INFINITY;
		for (let k = 0; k < along.points.length; k += 2) {
			nearest = Math.min(nearest, -cape.inlandAt(along.points[k] ?? 0, along.points[k + 1] ?? 0));
		}
		expect(nearest).toBeGreaterThan(CLEAR_CELLS / 2);
	});

	const OPEN: GroundReader = { heightAt: () => 0, inlandAt: () => -CLEAR_CELLS };
	const MM = METERS_PER_MM;
	type At = [x: number, y: number];
	const wayOf = (drawn: Float64Array, ground: GroundReader, vias?: Float64Array): At[] => {
		const way = findWay(drawn, LANE_CORRIDOR_M, ground, [], lane, view, vias);
		if (!way) throw new Error('no way');
		return pairsOf(way.points);
	};
	const pairsOf = (points: Float64Array): At[] =>
		Array.from(
			{ length: points.length / 2 },
			(_, k): At => [points[k * 2] ?? 0, points[k * 2 + 1] ?? 0],
		);
	/** How tightly a line bends where it bends most, as the radius of the round it follows there. */
	const tightestM = (line: readonly At[]) => {
		let tightest = Number.POSITIVE_INFINITY;
		// Read a millimeter to either side: nearer than that lie the points the line is drawn through.
		const reach = Math.ceil(MM / view.stepM);
		for (let k = reach; k + reach < line.length; k++) {
			const [ax, ay] = line[k - reach] as At;
			const [x, y] = line[k] as At;
			const [bx, by] = line[k + reach] as At;
			const before = Math.hypot(x - ax, y - ay);
			const after = Math.hypot(bx - x, by - y);
			const turn = Math.abs(
				Math.atan2(
					(x - ax) * (by - y) - (y - ay) * (bx - x),
					(x - ax) * (bx - x) + (y - ay) * (by - y),
				),
			);
			if (turn > 0) tightest = Math.min(tightest, (before + after) / 2 / turn);
		}
		return tightest;
	};
	const farthestAside = (line: readonly At[]) => {
		const [[ax, ay], [bx, by]] = [line[0] as At, line.at(-1) as At];
		const length = Math.hypot(bx - ax, by - ay);
		return line.reduce((most, [x, y]) => {
			const aside = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / length;
			return Math.abs(aside) > Math.abs(most) ? aside : most;
		}, 0);
	};

	// Regression: a lane ran in ruled legs with short bends between them, and read as jagged.
	it('is one long curve round a cape, with no corner in it', () => {
		const LEAST_ROUND_MM = 10;
		const round = stroke(
			from,
			[-60 * KM, CAPE_TIP_Y + 40 * KM],
			[60 * KM, CAPE_TIP_Y + 30 * KM],
			to,
		);
		expect(tightestM(wayOf(round, cape))).toBeGreaterThan(LEAST_ROUND_MM * MM);
	});

	it('keeps the sweep of the stroke it was drawn with, and none of a hand’s wobble', () => {
		const SWEEP_M = 80 * KM;
		const WOBBLE_M = 8 * KM;
		const drawn = Array.from({ length: 81 }, (_, k): At => {
			const t = k / 80;
			return [
				(t - 0.5) * 800 * KM,
				-Math.sin(t * Math.PI) * SWEEP_M + Math.sin(k * 1.7) * WOBBLE_M,
			];
		});
		const lane_ = wayOf(stroke(...drawn), OPEN);
		expect(farthestAside(lane_)).toBeLessThan(-SWEEP_M * 0.8);
		expect(farthestAside(lane_)).toBeGreaterThan(-SWEEP_M * 1.2);
		expect(tightestM(lane_)).toBeGreaterThan(40 * MM);
	});

	it('bows gently aside where nothing bends it: up the page, whichever end it was drawn from', () => {
		for (const [a, b] of [
			[from, to],
			[to, from],
		] as const) {
			const line = wayOf(stroke(a, b), OPEN);
			const top = Math.min(...line.map(([, y]) => y));
			expect(top / (400 * KM)).toBeCloseTo(-lane.bowOf, 2);
		}
		// A long one bows no farther than its most.
		const far = wayOf(stroke([-900 * KM, 0], [900 * KM, 0]), OPEN);
		expect(Math.min(...far.map(([, y]) => y))).toBeCloseTo(-lane.bowMostMm * MM, -3);
	});

	it('bows to the side its stroke leans to, and to the other where a shore lies in the way', () => {
		const leaning = wayOf(stroke(from, [0, 20 * KM], to), OPEN);
		expect(farthestAside(leaning)).toBeGreaterThan(0);
		// A shore just north of the stroke: the bow that would cross it goes south.
		const northShore: GroundReader = {
			heightAt: (_, y) => (y < -10 * KM ? LEVEL_M : 0),
			inlandAt: (_, y) => Math.max(-CLEAR_CELLS, Math.min(INLAND, (-10 * KM - y) / view.cellM)),
		};
		const line = wayOf(stroke(from, to), northShore);
		expect(Math.max(...line.map(([, y]) => y))).toBeGreaterThan(5 * KM);
		expect(line.every(([, y]) => y > -10 * KM)).toBe(true);
	});

	// Regression: a lane drawn from a harbor behind a spit hooked round the tip of the spit.
	it('leaves a harbor over the spit beside it, and does not hook round it', () => {
		const SPIT_M = 15 * KM;
		const spit: GroundReader = {
			heightAt: (x, y) => (Math.abs(x + 180 * KM) < SPIT_M / 2 && y < 40 * KM ? LEVEL_M : 0),
			inlandAt: (x, y) => {
				const outX = Math.abs(x + 180 * KM) - SPIT_M / 2;
				const outY = y - 40 * KM;
				return Math.max(-CLEAR_CELLS, Math.min(INLAND, -Math.max(outX, outY) / view.cellM));
			},
		};
		const line = wayOf(stroke(from, to), spit);
		const length = line.reduce((sum, [x, y], k) => {
			const [px, py] = line[k - 1] ?? [x, y];
			return sum + Math.hypot(x - px, y - py);
		}, 0);
		expect(length).toBeLessThan(400 * KM * 1.05);
		for (let k = 1; k < line.length; k++) {
			expect((line[k] as At)[0]).toBeGreaterThan((line[k - 1] as At)[0]);
		}
	});

	it('passes each point it must, on a curve through them all', () => {
		const vias: At[] = [
			[-60 * KM, 90 * KM],
			[80 * KM, -70 * KM],
		];
		const line = wayOf(stroke(from, to), OPEN, Float64Array.from(vias.flat()));
		for (const [vx, vy] of vias) {
			const nearest = Math.min(...line.map(([x, y]) => Math.hypot(x - vx, y - vy)));
			expect(nearest).toBeLessThan(view.stepM);
		}
		// As tight as a spline through these four points alone has to bend, and no tighter.
		expect(tightestM(line)).toBeGreaterThan(4 * MM);
	});

	it('is still found across an isthmus with no way round, and crosses no river', () => {
		const isthmus: GroundReader = {
			heightAt: (x) => (Math.abs(x) < CAPE_HALF_M ? LEVEL_M : 0),
			inlandAt: (x) => Math.max(-CLEAR_CELLS, (CAPE_HALF_M - Math.abs(x)) / view.cellM),
		};
		const way = findWay(stroke(from, to), TIGHT_CORRIDOR_M, isthmus, [river()], lane, view);
		expect(way?.afloat).toContain(0);
		expect(way?.crossings).toEqual([]);
	});

	it('keeps to the water on random coasts, whatever its band', () => {
		fc.assert(
			fc.property(
				fc.integer({ min: 20, max: 90 }),
				fc.integer({ min: -60, max: 60 }),
				(radiusKm, offKm) => {
					const inlandAt = (x: number, y: number) =>
						Math.min(
							INLAND,
							Math.max(
								-CLEAR_CELLS,
								(radiusKm * KM - Math.sqrt(x * x + (y - offKm * KM) ** 2)) / view.cellM,
							),
						);
					const islet: GroundReader = {
						heightAt: (x, y) => (inlandAt(x, y) > 0 ? LEVEL_M : 0),
						inlandAt,
					};
					const way = findWay(stroke(from, to), LANE_CORRIDOR_M, islet, [], lane, view);
					if (!way) return false;
					return [...way.afloat].slice(0, -1).every((afloat) => afloat === 1);
				},
			),
		);
	});
});
