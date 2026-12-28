import {
	type ClimateGenerator,
	climateGenerator,
	fantasyPack,
	type ReliefClass,
	terrainGenerator,
	type WatercourseGenerator,
	watercourseGenerator,
} from '@map/packs';
import { groundSource, nearestStretch, RIVERS, SURFACE_TILE_CELLS, TEMPERATE } from '@map/scene';
import type { Paths64 } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ringToPath } from '../geometry';
import { circle, FRAME, METERS_PER_MM } from '../test-fixtures';
import {
	groundReader,
	HeightCache,
	type Heights,
	heightfield,
	maxHeightM,
	plainFloorM,
} from './heightfield';
import { carved, RiverCache } from './rivers';
import {
	type Watercourse,
	WatercourseCache,
	type WatercourseInput,
	type Watershed,
	watercourses,
} from './watercourses';

const T = SURFACE_TILE_CELLS;
const ISLAND_RADIUS_M = 600_000;
/** A range running north to south down the middle of the island. */
const RANGE_HALF_WIDTH_M = 70_000;
const RANGE_HALF_LENGTH_M = 420_000;
const CELL_M = terrainGenerator.cellMm * METERS_PER_MM;
const HILLS_RADIUS_M = 80_000;
const VALLEY_M = watercourseGenerator.valleyMm * METERS_PER_MM;
const WIDEST_M = watercourseGenerator.widestMm * METERS_PER_MM;
/** Ground between these heights is open plain: above the shore's rise, below any peak. */
const PLAIN_ABOVE_M = 250;
const PLAIN_BELOW_M = 450;
/** How far an edit lifts the land of a tile it changes. */
const RAISED_M = 5;

const range: Paths64 = [
	ringToPath(
		Float64Array.from([
			-RANGE_HALF_WIDTH_M,
			-RANGE_HALF_LENGTH_M,
			RANGE_HALF_WIDTH_M,
			-RANGE_HALF_LENGTH_M,
			RANGE_HALF_WIDTH_M,
			RANGE_HALF_LENGTH_M,
			-RANGE_HALF_WIDTH_M,
			RANGE_HALF_LENGTH_M,
		]),
		FRAME.quantumM,
		0,
	),
];

const ground: Heights = heightfield(
	{
		land: [ringToPath(circle(0, 0, ISLAND_RADIUS_M), FRAME.quantumM, 0)],
		relief: fantasyPack.relief.map((cls: ReliefClass) => ({
			cls,
			outline: cls.id === 'mountains' ? range : [],
		})),
		generator: terrainGenerator,
		frame: FRAME,
		metersPerMm: METERS_PER_MM,
	},
	new HeightCache(),
);
const read = groundReader(ground);

/** The island's world: twice the island's width each way. */
const EXTENT = {
	minX: -ISLAND_RADIUS_M * 2,
	minY: -ISLAND_RADIUS_M * 2,
	maxX: ISLAND_RADIUS_M * 2,
	maxY: ISLAND_RADIUS_M * 2,
};
/** The middle latitudes with no span: one climate everywhere, in which rain falls by its share. */
const EVEN_CLIMATE: ClimateGenerator = { ...climateGenerator, latitudeDeg: 45, spanDeg: 0 };

function inputFor(
	weather: Partial<WatercourseGenerator> = {},
	on: Heights = ground,
	climate: ClimateGenerator = EVEN_CLIMATE,
): WatercourseInput {
	return {
		ground: on,
		generator: { ...watercourseGenerator, ...weather },
		climate,
		extent: EXTENT,
		plainFloorM: plainFloorM(terrainGenerator),
		maxHeightM: maxHeightM(terrainGenerator),
		seaDepthM: terrainGenerator.seaDepthM,
		frame: FRAME,
		metersPerMm: METERS_PER_MM,
	};
}

function watershedOf(
	weather: Partial<WatercourseGenerator> = {},
	cache = new WatercourseCache(),
	climate: ClimateGenerator = EVEN_CLIMATE,
): Watershed {
	return watercourses(inputFor(weather, ground, climate), cache);
}

function coursesOf(
	weather: Partial<WatercourseGenerator> = {},
	cache = new WatercourseCache(),
): Watercourse[] {
	return watershedOf(weather, cache).courses;
}

const courses = coursesOf();
const pointsOf = ({ course }: Watercourse) =>
	Array.from({ length: course.length / 2 }, (_, i) => [course[i * 2] ?? 0, course[i * 2 + 1] ?? 0]);
const endOf = (course: Watercourse) => pointsOf(course).at(-1) ?? [0, 0];

/** The length of the stretches that carry water and pass the test. */
function wetLength(list: readonly Watercourse[], where: (x: number, y: number) => boolean): number {
	let total = 0;
	for (const course of list) {
		const points = pointsOf(course);
		for (let i = 0; i + 1 < points.length; i++) {
			const [ax = 0, ay = 0] = points[i] ?? [];
			const [bx = 0, by = 0] = points[i + 1] ?? [];
			if ((course.halves[i] ?? 0) > 0 && where(ax, ay)) total += Math.hypot(bx - ax, by - ay);
		}
	}
	return total;
}

/** The area of the water that passes the test. */
function wetArea(list: readonly Watercourse[], where: (x: number, y: number) => boolean): number {
	let total = 0;
	for (const course of list) {
		const points = pointsOf(course);
		for (let i = 0; i + 1 < points.length; i++) {
			const [ax = 0, ay = 0] = points[i] ?? [];
			const [bx = 0, by = 0] = points[i + 1] ?? [];
			if (where(ax, ay)) total += Math.hypot(bx - ax, by - ay) * (course.halves[i] ?? 0) * 2;
		}
	}
	return total;
}

/** Every course ends in water, or exactly on another course. */
function expectToReachWater(list: readonly Watercourse[], on: ReturnType<typeof groundReader>) {
	const everyPoint = list.flatMap((course) => pointsOf(course).map((point) => ({ course, point })));
	for (const course of list) {
		const [x = 0, y = 0] = endOf(course);
		if (on.inlandAt(x, y) <= 0) continue;
		const joined = everyPoint.some(
			({ course: other, point: [ox = 0, oy = 0] }) =>
				other !== course && Math.abs(ox - x) < 1 && Math.abs(oy - y) < 1,
		);
		expect(joined).toBe(true);
	}
}

/** No course's water rises on its way down. */
function expectNeverToRise(list: readonly Watercourse[]) {
	for (const { levels } of list) {
		for (let i = 1; i < levels.length; i++) {
			expect(levels[i] ?? 0).toBeLessThanOrEqual(levels[i - 1] ?? 0);
		}
	}
}

describe('watercourses', () => {
	it('finds courses on an island, with a width, a level, a bed and a valley at every point', () => {
		expect(courses.length).toBeGreaterThan(20);
		for (const course of courses) {
			const points = course.course.length / 2;
			expect(points).toBeGreaterThan(1);
			for (const values of [course.halves, course.levels, course.beds, course.drops]) {
				expect(values.length).toBe(points);
				expect(values.every((value) => Number.isFinite(value) && value >= 0)).toBe(true);
			}
		}
		expect(wetLength(courses, () => true)).toBeGreaterThan(ISLAND_RADIUS_M);
	});

	it('runs every course to the water, or into another course exactly', () => {
		expectToReachWater(courses, read);
	});

	it('never lets the water rise on its way down', () => {
		expectNeverToRise(courses);
	});

	it('starts a course dry or as a thread, and never dries it up once it flows', () => {
		const THREAD_M = 0.1 * METERS_PER_MM;
		let dryHeads = 0;
		for (const { halves } of courses) {
			const first = halves.findIndex((half) => half > 0);
			if (first === -1) continue;
			if (first > 0) dryHeads += 1;
			expect((halves[first] ?? 0) * 2).toBeLessThanOrEqual(first > 0 ? THREAD_M : WIDEST_M * 1.3);
			expect(halves.subarray(first).every((half) => half > 0)).toBe(true);
		}
		expect(dryHeads).toBeGreaterThan(0);
	});

	it('widens where courses have joined: trunks carry wider water than the streams feeding them', () => {
		const ends = courses.map(endOf);
		const widest = (course: Watercourse) => Math.max(...course.halves);
		const fedBy = (course: Watercourse) =>
			ends.filter(([x = 0, y = 0], index) => {
				if (courses[index] === course) return false;
				return pointsOf(course).some(
					([px = 0, py = 0]) => Math.abs(px - x) < 1 && Math.abs(py - y) < 1,
				);
			}).length;
		const mean = (values: number[]) =>
			values.reduce((sum, value) => sum + value, 0) / values.length;
		const trunks = courses.filter((course) => fedBy(course) >= 2).map(widest);
		const leaves = courses.filter((course) => fedBy(course) === 0).map(widest);
		expect(trunks.length).toBeGreaterThan(0);
		expect(mean(trunks)).toBeGreaterThan(mean(leaves) * 1.5);
	});

	it('never takes water wider than the widest allowed, give or take its banks’ wander', () => {
		const most = WIDEST_M * (1 + watercourseGenerator.widthVariation);
		for (const { halves } of courses) {
			for (const half of halves) expect(half * 2).toBeLessThanOrEqual(most + 1e-6);
		}
	});

	it('is the same every time', () => {
		expect(coursesOf()).toEqual(courses);
	});

	it('is the very same result while the ground and the weather stand', () => {
		const cache = new WatercourseCache();
		const first = coursesOf({}, cache);
		expect(coursesOf({}, cache)).toBe(first);
		expect(coursesOf({ raininess: 1.2 }, cache)).not.toBe(first);
	});

	it('draws again only the courses a change to the ground comes near, each as a fresh run would', () => {
		const heights = new HeightCache();
		const groundWith = (hills: Paths64) =>
			heightfield(
				{
					land: [ringToPath(circle(0, 0, ISLAND_RADIUS_M), FRAME.quantumM, 0)],
					relief: fantasyPack.relief.map((cls: ReliefClass) => ({
						cls,
						outline: cls.id === 'mountains' ? range : cls.id === 'hills' ? hills : [],
					})),
					generator: terrainGenerator,
					frame: FRAME,
					metersPerMm: METERS_PER_MM,
				},
				heights,
			);
		const inferred = (onGround: Heights, cache: WatercourseCache) =>
			watercourses(inputFor({}, onGround), cache).courses;
		const cache = new WatercourseCache();
		const before = inferred(groundWith([]), cache);
		const drawnBefore = cache.drawn;
		expect(drawnBefore).toBe(before.length);
		// Hills rise near the island's eastern shore: the west is as it was.
		const hilly = groundWith([
			ringToPath(circle(ISLAND_RADIUS_M * 0.6, 0, HILLS_RADIUS_M), FRAME.quantumM, 0),
		]);
		const after = inferred(hilly, cache);
		expect(after).toEqual(inferred(hilly, new WatercourseCache()));
		const keptAsTheyWere = after.filter((course) => before.includes(course)).length;
		expect(keptAsTheyWere).toBeGreaterThan(0);
		expect(cache.drawn - drawnBefore).toBe(after.length - keptAsTheyWere);
		expect(cache.drawn - drawnBefore).toBeGreaterThan(0);
	});

	// How far each node lies from the shore was measured over the whole map on every change to
	// the ground, though relief painted inland moves no shore.
	it('measures how far each node lies from the shore once for as long as the shore stands, and anew when it moves', () => {
		const heights = new HeightCache();
		const groundOn = (radiusM: number, hills: Paths64) =>
			heightfield(
				{
					land: [ringToPath(circle(0, 0, radiusM), FRAME.quantumM, 0)],
					relief: fantasyPack.relief.map((cls: ReliefClass) => ({
						cls,
						outline: cls.id === 'mountains' ? range : cls.id === 'hills' ? hills : [],
					})),
					generator: terrainGenerator,
					frame: FRAME,
					metersPerMm: METERS_PER_MM,
				},
				heights,
			);
		const hills = [ringToPath(circle(ISLAND_RADIUS_M * 0.6, 0, HILLS_RADIUS_M), FRAME.quantumM, 0)];
		const cache = new WatercourseCache();
		watercourses(inputFor({}, groundOn(ISLAND_RADIUS_M, [])), cache);
		const measured = cache.inland?.inlandM;
		expect(measured).toBeDefined();
		// Hills rise inland: the shore is where it was.
		const hilly = groundOn(ISLAND_RADIUS_M, hills);
		const afterHills = watercourses(inputFor({}, hilly), cache);
		expect(cache.inland?.inlandM).toBe(measured);
		expect(afterHills).toEqual(watercourses(inputFor({}, hilly), new WatercourseCache()));
		// The island grows: its shore has moved.
		const larger = groundOn(ISLAND_RADIUS_M * 1.1, hills);
		const afterGrowth = watercourses(inputFor({}, larger), cache);
		expect(cache.inland?.inlandM).not.toBe(measured);
		expect(afterGrowth).toEqual(watercourses(inputFor({}, larger), new WatercourseCache()));
	});

	it('rains on the side the wind reaches first: each side carries more water under its own wind', () => {
		const west = (x: number) => x < -RANGE_HALF_WIDTH_M;
		const east = (x: number) => x > RANGE_HALF_WIDTH_M;
		const fromWest = coursesOf({ windFromDeg: 270 });
		const fromEast = coursesOf({ windFromDeg: 90 });
		expect(wetArea(fromWest, west)).toBeGreaterThan(wetArea(fromEast, west) * 1.15);
		expect(wetArea(fromEast, east)).toBeGreaterThan(wetArea(fromWest, east) * 1.15);
	});

	it('shows more water with more rain, and less with a higher threshold', () => {
		const all = () => true;
		const usual = wetLength(courses, all);
		expect(wetLength(coursesOf({ raininess: 1.6 }), all)).toBeGreaterThan(usual * 1.1);
		expect(wetLength(coursesOf({ raininess: 0.3 }), all)).toBeLessThan(usual * 0.8);
		expect(wetLength(coursesOf({ sourceFlow: 40 }), all)).toBeLessThan(usual * 0.8);
	});

	it('keeps to low ground among the peaks', () => {
		const inRange = (x: number, y: number) =>
			Math.abs(x) < RANGE_HALF_WIDTH_M * 0.7 && Math.abs(y) < RANGE_HALF_LENGTH_M * 0.9;
		let along = 0;
		let alongCount = 0;
		for (const course of courses) {
			for (const [x = 0, y = 0] of pointsOf(course)) {
				if (!inRange(x, y)) continue;
				along += read.heightAt(x, y);
				alongCount += 1;
			}
		}
		let around = 0;
		let aroundCount = 0;
		for (let y = -RANGE_HALF_LENGTH_M * 0.9; y < RANGE_HALF_LENGTH_M * 0.9; y += CELL_M * 3) {
			for (let x = -RANGE_HALF_WIDTH_M * 0.7; x < RANGE_HALF_WIDTH_M * 0.7; x += CELL_M * 3) {
				around += read.heightAt(x, y);
				aroundCount += 1;
			}
		}
		expect(alongCount).toBeGreaterThan(50);
		expect(along / alongCount).toBeLessThan((around / aroundCount) * 0.75);
	});

	it('never crosses one course over another', () => {
		interface Stretch {
			course: number;
			ax: number;
			ay: number;
			bx: number;
			by: number;
		}
		const stretches: Stretch[] = [];
		courses.forEach((course, index) => {
			const points = pointsOf(course);
			for (let i = 0; i + 1 < points.length; i++) {
				const [ax = 0, ay = 0] = points[i] ?? [];
				const [bx = 0, by = 0] = points[i + 1] ?? [];
				stretches.push({ course: index, ax, ay, bx, by });
			}
		});
		const BUCKET_M = CELL_M * 4;
		const buckets = new Map<string, Stretch[]>();
		for (const stretch of stretches) {
			for (const [x, y] of [
				[stretch.ax, stretch.ay],
				[stretch.bx, stretch.by],
			] as const) {
				const key = `${Math.floor(x / BUCKET_M)},${Math.floor(y / BUCKET_M)}`;
				const bucket = buckets.get(key) ?? [];
				if (!bucket.includes(stretch)) bucket.push(stretch);
				buckets.set(key, bucket);
			}
		}
		const side = (s: Stretch, x: number, y: number) =>
			Math.sign((s.bx - s.ax) * (y - s.ay) - (s.by - s.ay) * (x - s.ax));
		let crossings = 0;
		for (const bucket of buckets.values()) {
			for (let i = 0; i < bucket.length; i++) {
				for (let j = i + 1; j < bucket.length; j++) {
					const a = bucket[i] as Stretch;
					const b = bucket[j] as Stretch;
					if (a.course === b.course) continue;
					// Two stretches cross when each has the other's ends on opposite sides of it.
					if (
						side(a, b.ax, b.ay) * side(a, b.bx, b.by) < 0 &&
						side(b, a.ax, a.ay) * side(b, a.bx, a.by) < 0
					) {
						crossings += 1;
					}
				}
			}
		}
		expect(crossings).toBe(0);
	});

	it('finds none where no rain falls', () => {
		expect(coursesOf({ raininess: 0 })).toEqual([]);
	});

	it('finds none where there is no land', () => {
		const sea = heightfield(
			{
				land: [],
				relief: [],
				generator: terrainGenerator,
				frame: FRAME,
				metersPerMm: METERS_PER_MM,
			},
			new HeightCache(),
		);
		expect(watercourses(inputFor({}, sea), new WatercourseCache())).toEqual({
			courses: [],
			water: [],
		});
	});
});

describe('mountains painted across a river', () => {
	/** How wide a range is painted across the river, and how near its middle counts as through it. */
	const ACROSS_M = 90_000;
	const THROUGH_SHARE = 0.5;
	const BESIDE_SHARE = 2;
	const islandWith = (mountains: Paths64): Heights =>
		heightfield(
			{
				land: [ringToPath(circle(0, 0, ISLAND_RADIUS_M), FRAME.quantumM, 0)],
				relief: fantasyPack.relief.map((cls: ReliefClass) => ({
					cls,
					outline: cls.id === 'mountains' ? mountains : [],
				})),
				generator: terrainGenerator,
				frame: FRAME,
				metersPerMm: METERS_PER_MM,
			},
			new HeightCache(),
		);
	const plain = islandWith([]);
	const before = watercourses(inputFor({}, plain), new WatercourseCache()).courses;
	/** The island's widest river, and a point halfway down its water. */
	const river = before.reduce((widest, course) =>
		Math.max(...course.halves) > Math.max(...widest.halves) ? course : widest,
	);
	const source = river.halves.findIndex((half) => half > 0);
	const midway = Math.floor((source + river.halves.length) / 2);
	const [x = 0, y = 0] = pointsOf(river)[midway] ?? [];
	const raised = islandWith([ringToPath(circle(x, y, ACROSS_M), FRAME.quantumM, 0)]);
	const after = watercourses(inputFor({}, raised), new WatercourseCache()).courses;
	const from = (px: number, py: number) => Math.hypot(px - x, py - y);
	const through = (px: number, py: number) => from(px, py) < ACROSS_M * THROUGH_SHARE;
	const beside = (px: number, py: number) =>
		from(px, py) >= ACROSS_M && from(px, py) < ACROSS_M * BESIDE_SHARE;

	it('takes the river round them: no water through the new range, and more beside it', () => {
		// Water ran there, a river's width of it, on ground now raised into peaks.
		expect((river.halves[midway] ?? 0) * 2).toBeGreaterThan(WIDEST_M * 0.3);
		expect(wetArea(before, through)).toBeGreaterThan(0);
		expect(groundReader(raised).heightAt(x, y)).toBeGreaterThan(PLAIN_BELOW_M);
		expect(wetArea(after, through)).toBeLessThan(wetArea(before, through) * 0.1);
		expect(wetArea(after, beside)).toBeGreaterThan(wetArea(before, beside) * 1.2);
	});

	it('still runs every course to the water, never uphill, and loses no river over it', () => {
		expectToReachWater(after, groundReader(raised));
		expectNeverToRise(after);
		// The land carries about as much water as before: the river was moved, not ended.
		const everywhere = () => true;
		expect(wetArea(after, everywhere)).toBeGreaterThan(wetArea(before, everywhere) * 0.85);
		expect(wetLength(after, everywhere)).toBeGreaterThan(wetLength(before, everywhere) * 0.85);
	});
});

describe('how wet the land is', () => {
	/** A band of points on one side of the range, clear of it and of the shore. */
	const SIDE_FROM_M = RANGE_HALF_WIDTH_M * 2;
	const SIDE_TO_M = ISLAND_RADIUS_M * 0.6;
	const SIDE_STEPS = 6;
	/** The mean wetness on a side of the range: -1 is west of it, 1 east. */
	const wetnessOn = (
		side: 1 | -1,
		weather: Partial<WatercourseGenerator> = {},
		climate: ClimateGenerator = EVEN_CLIMATE,
	) => {
		const { moisture } = watershedOf(weather, undefined, climate);
		if (!moisture) throw new Error('an island has moisture');
		const source = groundSource([], undefined, {
			...moisture,
			warmth: new Float32Array(moisture.wetness.length).fill(TEMPERATE),
			coolingPerM: 0,
		});
		let total = 0;
		for (let across = 0; across <= SIDE_STEPS; across++) {
			for (let along = -SIDE_STEPS; along <= SIDE_STEPS; along++) {
				const x = side * (SIDE_FROM_M + ((SIDE_TO_M - SIDE_FROM_M) * across) / SIDE_STEPS);
				total += source.wetnessAt(x, (RANGE_HALF_LENGTH_M * 0.5 * along) / SIDE_STEPS);
			}
		}
		return total / ((SIDE_STEPS + 1) * (2 * SIDE_STEPS + 1));
	};
	const { moisture } = watershedOf();

	it('lies on the sea floor’s grid, one value to each node of the rain, from parched to soaked', () => {
		const { sea } = ground;
		expect(moisture).toMatchObject({
			cellM: sea?.cellM,
			originI: sea?.originI,
			originJ: sea?.originJ,
			width: sea?.width,
			height: sea?.height,
		});
		for (const wet of moisture?.wetness ?? []) {
			expect(wet).toBeGreaterThanOrEqual(0);
			expect(wet).toBeLessThanOrEqual(1);
		}
	});

	it('is wetter on the side of a range the wind reaches first, and drier in its lee', () => {
		expect(wetnessOn(-1, { windFromDeg: 270 })).toBeGreaterThan(
			wetnessOn(1, { windFromDeg: 270 }) + 0.15,
		);
		expect(wetnessOn(1, { windFromDeg: 90 })).toBeGreaterThan(
			wetnessOn(-1, { windFromDeg: 90 }) + 0.15,
		);
	});

	it('has a drier lee the more the high ground wrings out of the air', () => {
		const lee = (rainShadow: number) => {
			const weather = { windFromDeg: 270, raininess: 0.6, rainShadow };
			return wetnessOn(-1, weather) - wetnessOn(1, weather);
		};
		expect(lee(1.5)).toBeGreaterThan(lee(0.3) + 0.05);
	});

	it('is nowhere drier under more rain, and parched under none', () => {
		const wetness = (raininess: number) => watershedOf({ raininess }).moisture?.wetness ?? [];
		const usual = wetness(watercourseGenerator.raininess);
		const rainier = wetness(watercourseGenerator.raininess * 1.5);
		expect(rainier.every((wet, k) => wet >= (usual[k] ?? 0))).toBe(true);
		expect(rainier.some((wet, k) => wet > (usual[k] ?? 0))).toBe(true);
		expect(wetness(0).every((wet) => wet === 0)).toBe(true);
	});

	describe('by latitude and by the way to the sea', () => {
		/** Rain light enough that the island's inland is neither soaked nor parched: wetter and drier both show. */
		const LIGHT_RAIN = { raininess: 0.6 };
		const at = (latitudeDeg: number): ClimateGenerator => ({ ...EVEN_CLIMATE, latitudeDeg });
		const wetnessAt = (latitudeDeg: number) =>
			(wetnessOn(-1, LIGHT_RAIN, at(latitudeDeg)) + wetnessOn(1, LIGHT_RAIN, at(latitudeDeg))) / 2;
		const waterAt = (latitudeDeg: number) =>
			wetLength(watershedOf({}, undefined, at(latitudeDeg)).courses, () => true);

		it('is dry in the belts around 30 degrees and toward the poles, wet at the equator and around 60', () => {
			const middling = wetnessAt(45);
			for (const dry of [30, -30, 90]) expect(wetnessAt(dry)).toBeLessThan(middling - 0.1);
			for (const wet of [0, 60, -60]) expect(wetnessAt(wet)).toBeGreaterThan(middling + 0.1);
		});

		it('feeds more and longer rivers in a wet belt than in a dry one', () => {
			expect(waterAt(60)).toBeGreaterThan(waterAt(45) * 1.1);
			expect(waterAt(30)).toBeLessThan(waterAt(45) * 0.9);
		});

		it('rains alike north and south of the equator', () => {
			expect(wetnessAt(-52)).toBeCloseTo(wetnessAt(52), 6);
		});

		it('is drier the farther the wind has come over land, by the rain lost to the air on the way', () => {
			/** A line across the island south of its range: level land from shore to shore. */
			const SOUTH_M = RANGE_HALF_LENGTH_M * 1.2;
			const ASHORE_M = -ISLAND_RADIUS_M * 0.4;
			const ACROSS_M = ISLAND_RADIUS_M * 0.4;
			const wetnessAlong = (weather: Partial<WatercourseGenerator>, x: number) => {
				const { moisture } = watershedOf({ ...LIGHT_RAIN, windFromDeg: 270, ...weather });
				if (!moisture) throw new Error('an island has moisture');
				const climate = {
					...moisture,
					warmth: new Float32Array(moisture.wetness.length),
					coolingPerM: 0,
				};
				return groundSource([], undefined, climate).wetnessAt(x, SOUTH_M);
			};
			const kept = { inlandDrying: 0 };
			const lost = { inlandDrying: 0.01 };
			const lostAshore = wetnessAlong(kept, ASHORE_M) - wetnessAlong(lost, ASHORE_M);
			const lostAcross = wetnessAlong(kept, ACROSS_M) - wetnessAlong(lost, ACROSS_M);
			expect(lostAshore).toBeGreaterThanOrEqual(0);
			expect(lostAcross).toBeGreaterThan(0.05);
			expect(lostAcross).toBeGreaterThan(lostAshore * 1.5);
		});

		it('infers the rivers anew when the map is moved on its planet', () => {
			const cache = new WatercourseCache();
			const first = watershedOf({}, cache, at(45));
			expect(watershedOf({}, cache, at(45))).toBe(first);
			expect(watershedOf({}, cache, at(30))).not.toBe(first);
		});
	});

	it('is the same every time, and the very same while the ground and the weather stand', () => {
		expect(watershedOf().moisture).toEqual(moisture);
		const cache = new WatercourseCache();
		const first = watershedOf({}, cache);
		expect(watershedOf({}, cache)).toBe(first);
		expect(watershedOf({ windFromDeg: 90 }, cache).moisture?.key).not.toBe(first.moisture?.key);
	});
});

describe('the ground carved by watercourses', () => {
	const options = { generator: watercourseGenerator, metersPerMm: METERS_PER_MM };
	const cut = carved(ground, courses, options, new RiverCache());
	const cutRead = groundReader(cut);

	it('never raises the ground', () => {
		let lowered = 0;
		for (const [id, tile] of cut.tiles) {
			const before = ground.tiles.get(id);
			tile.heights.forEach((height, cell) => {
				expect(height).toBeLessThanOrEqual(before?.heights[cell] ?? 0);
				if (height < (before?.heights[cell] ?? 0)) lowered += 1;
			});
		}
		expect(lowered).toBeGreaterThan(0);
	});

	it('leaves tiles no course comes near exactly as they were', () => {
		// So dry a world that only a few courses are left.
		const few = coursesOf({ sourceFlow: 400 });
		expect(few.length).toBeGreaterThan(0);
		const sparse = carved(ground, few, options, new RiverCache());
		const untouched = [...sparse.tiles].filter(([id, tile]) => ground.tiles.get(id) === tile);
		expect(untouched.length).toBeGreaterThan(0);
		expect(untouched.length).toBeLessThan(sparse.tiles.size);
	});

	it('lets the land down to flowing water: a bed and a valley under every course on the plain', () => {
		let checked = 0;
		for (const course of courses) {
			pointsOf(course).forEach(([x = 0, y = 0], i) => {
				const before = read.heightAt(x, y);
				// On the open plain, well above the shore: there the whole valley has room.
				if ((course.halves[i] ?? 0) <= 0 || before < PLAIN_ABOVE_M || before > PLAIN_BELOW_M)
					return;
				expect(cutRead.heightAt(x, y)).toBeLessThan(before - (course.drops[i] ?? 0) * 0.5);
				checked += 1;
			});
		}
		expect(checked).toBeGreaterThan(100);
	});

	it('leaves the ground alone beyond a valley’s reach', () => {
		const stretches = courses.flatMap((course) => pointsOf(course));
		const FAR_M = VALLEY_M + WIDEST_M + CELL_M * 2;
		let checked = 0;
		for (let y = -ISLAND_RADIUS_M; y < ISLAND_RADIUS_M; y += CELL_M * 9) {
			for (let x = -ISLAND_RADIUS_M; x < ISLAND_RADIUS_M; x += CELL_M * 9) {
				const cx = (Math.floor(x / CELL_M) + 0.5) * CELL_M;
				const cy = (Math.floor(y / CELL_M) + 0.5) * CELL_M;
				if (stretches.some(([px = 0, py = 0]) => Math.hypot(px - cx, py - cy) < FAR_M)) continue;
				expect(cutRead.heightAt(cx, cy)).toBe(read.heightAt(cx, cy));
				checked += 1;
			}
		}
		expect(checked).toBeGreaterThan(100);
	});

	it('keeps ground cover off the water and clear of its banks, and lets it stand elsewhere', () => {
		let inWater = 0;
		let clear = 0;
		for (const tile of cut.tiles.values()) {
			if (!tile.rivers || !tile.clear) continue;
			for (let cell = 0; cell < T * T; cell++) {
				// Only land can be covered: a course's run out into the sea clears nothing.
				if ((ground.tiles.get(`${tile.ti},${tile.tj}`)?.heights[cell] ?? 0) <= 0) continue;
				const reading = nearestStretch(tile.rivers, (cell % T) + 0.5, Math.floor(cell / T) + 0.5);
				if (!reading) {
					// No water is listed near this part of the tile: none is near enough to clear it.
					expect(tile.clear[cell]).toBe(1);
					clear += 1;
					continue;
				}
				// The ground is carved along a course a little more coarsely than its water is drawn.
				if ((reading.axis - reading.half) * CELL_M < -CELL_M / 4) {
					expect(tile.clear[cell]).toBeLessThan(0.2);
					inWater += 1;
				}
			}
		}
		expect(inWater).toBeGreaterThan(0);
		expect(clear).toBeGreaterThan(0);
	});

	it('lists the water near every part of a tile: the nearest bank is found from the tile alone', () => {
		interface Wet {
			ax: number;
			ay: number;
			bx: number;
			by: number;
			halfA: number;
			halfB: number;
		}
		const wet: Wet[] = [];
		for (const course of courses) {
			const points = pointsOf(course);
			for (let i = 0; i + 1 < points.length; i++) {
				const halfA = course.halves[i] ?? 0;
				const halfB = course.halves[i + 1] ?? 0;
				if (halfA <= 0 && halfB <= 0) continue;
				const [ax = 0, ay = 0] = points[i] ?? [];
				const [bx = 0, by = 0] = points[i + 1] ?? [];
				wet.push({ ax, ay, bx, by, halfA, halfB });
			}
		}
		/** How far a point lies from the nearest bank of any water, looking at every stretch. */
		const fromNearestBank = (x: number, y: number) => {
			let nearest = Number.POSITIVE_INFINITY;
			for (const { ax, ay, bx, by, halfA, halfB } of wet) {
				const lengthSquared = (bx - ax) ** 2 + (by - ay) ** 2;
				const along =
					lengthSquared > 0
						? Math.min(
								1,
								Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / lengthSquared),
							)
						: 0;
				const axis = Math.hypot(x - ax - (bx - ax) * along, y - ay - (by - ay) * along);
				nearest = Math.min(nearest, axis - (halfA + (halfB - halfA) * along));
			}
			return nearest;
		};
		fc.assert(
			fc.property(
				fc.integer({ min: 0, max: wet.length - 1 }),
				fc.double({ min: 0, max: 1, noNaN: true }),
				fc.double({ min: -1.5, max: 1.5, noNaN: true }),
				fc.double({ min: -1.5, max: 1.5, noNaN: true }),
				(index, along, offX, offY) => {
					const { ax, ay, bx, by } = wet[index] as Wet;
					const x = ax + (bx - ax) * along + offX * CELL_M;
					const y = ay + (by - ay) * along + offY * CELL_M;
					const ti = Math.floor(x / CELL_M / T);
					const tj = Math.floor(y / CELL_M / T);
					const rivers = cut.tiles.get(`${ti},${tj}`)?.rivers;
					// Water this near is always on a tile that holds land or shore.
					if (!rivers) return;
					const reading = nearestStretch(rivers, x / CELL_M - ti * T, y / CELL_M - tj * T);
					const expected = fromNearestBank(x, y) / CELL_M;
					expect(reading).toBeDefined();
					expect((reading?.axis ?? 0) - (reading?.half ?? 0)).toBeCloseTo(expected, 3);
				},
			),
			{ numRuns: 300 },
		);
		expect(RIVERS.marginCells).toBeGreaterThanOrEqual(1.5);
	});

	it('is the very same ground while nothing changes, and recarves only near a course that did', () => {
		const cache = new RiverCache();
		const first = carved(ground, courses, options, cache);
		expect(carved(ground, courses, options, cache)).toBe(first);
		// One course fewer: tiles away from it are kept as they were.
		const fewer = courses.slice(1);
		const second = carved(ground, fewer, options, cache);
		const kept = [...second.tiles].filter(([id, tile]) => first.tiles.get(id) === tile).length;
		expect(kept).toBeGreaterThan(second.tiles.size * 0.5);
		expect(kept).toBeLessThan(second.tiles.size);
		for (const [id, tile] of carved(ground, fewer, options, new RiverCache()).tiles) {
			expect(second.tiles.get(id)?.heights).toEqual(tile.heights);
		}
	});

	it('gives what a fresh carve gives, whatever was carved before', () => {
		const ids = [...ground.tiles.keys()];
		const change = fc.record({
			// Courses that have dried up, and tiles whose ground an edit has raised.
			dry: fc.subarray(
				courses.map((_, index) => index),
				{ maxLength: 3 },
			),
			raised: fc.subarray(ids, { maxLength: 4 }),
		});
		fc.assert(
			fc.property(fc.array(change, { minLength: 2, maxLength: 3 }), (changes) => {
				const cache = new RiverCache();
				for (const { dry, raised } of changes) {
					const flowing = courses.filter((_, index) => !dry.includes(index));
					const tiles = new Map(ground.tiles);
					for (const id of raised) {
						const tile = ground.tiles.get(id);
						if (!tile) continue;
						tiles.set(id, {
							...tile,
							fingerprint: `${tile.fingerprint}:raised`,
							heights: tile.heights.map((height) => (height > 0 ? height + RAISED_M : height)),
						});
					}
					const under = { ...ground, tiles };
					const kept = carved(under, flowing, options, cache);
					const fresh = carved(under, flowing, options, new RiverCache());
					const differing = [...fresh.tiles].filter(([id, tile]) => {
						const held = kept.tiles.get(id);
						return (
							held?.fingerprint !== tile.fingerprint ||
							held.heights.some((height, cell) => height !== tile.heights[cell]) ||
							JSON.stringify(held.rivers) !== JSON.stringify(tile.rivers)
						);
					});
					expect(differing.map(([id]) => id)).toEqual([]);
					expect(kept.tiles.size).toBe(fresh.tiles.size);
				}
			}),
			{ numRuns: 12 },
		);
	});

	it('gives what a fresh carve gives when a course rises a point farther down', () => {
		// The ground is cut along every second point of a course's water, counted from where the
		// water begins. A source one point farther down moves every point the cut joins, as far
		// as the mouth, though below the source the water is drawn exactly where it was.
		const wetPoints = ({ halves }: Watercourse) => halves.filter((half) => half > 0).length;
		const longest = courses.reduce((a, b) => (wetPoints(b) > wetPoints(a) ? b : a));
		const source = longest.halves.findIndex((half) => half > 0);
		const halves = Float64Array.from(longest.halves);
		halves[source] = 0;
		const moved = courses.map((course) => (course === longest ? { ...longest, halves } : course));
		const cache = new RiverCache();
		carved(ground, courses, options, cache);
		const kept = carved(ground, moved, options, cache);
		const fresh = carved(ground, moved, options, new RiverCache());
		const differing = [...fresh.tiles].filter(([id, tile]) => {
			const held = kept.tiles.get(id);
			return !held || held.heights.some((height, cell) => height !== tile.heights[cell]);
		});
		expect(differing.map(([id]) => id)).toEqual([]);
	});

	it('leaves a tile the very tile it was where a course moves by less than the ground tells', () => {
		const wetPoints = ({ halves }: Watercourse) => halves.filter((half) => half > 0).length;
		const longest = courses.reduce((a, b) => (wetPoints(b) > wetPoints(a) ? b : a));
		// A hair's breadth: far less than single precision tells of a height or of where water runs.
		const HAIR_M = 1e-7;
		const course = longest.course.map((value) => value + HAIR_M);
		const moved = courses.map((each) => (each === longest ? { ...longest, course } : each));
		const cache = new RiverCache();
		const first = carved(ground, courses, options, cache);
		const second = carved(ground, moved, options, cache);
		expect(second).not.toBe(first);
		let alongIt = 0;
		for (const [id, tile] of second.tiles) {
			const was = first.tiles.get(id);
			const same =
				was !== undefined &&
				tile.heights.every((height, cell) => height === was.heights[cell]) &&
				JSON.stringify([tile.clear, tile.rivers]) === JSON.stringify([was.clear, was.rivers]);
			expect(tile === was).toBe(same);
			if (same && tile.rivers) alongIt += 1;
		}
		expect(alongIt).toBeGreaterThan(0);
		const fresh = carved(ground, moved, options, new RiverCache());
		for (const [id, tile] of fresh.tiles) {
			expect(second.tiles.get(id)?.fingerprint).toBe(tile.fingerprint);
		}
	});

	// Regression: a river cannot rise again after low ground, so it ran up to 300 m below the plain,
	// in a trench with walls nearly twice as steep as the banks of other rivers.
	describe('past low ground', () => {
		const LOW_RADIUS_M = 110_000;
		const basin = heightfield(
			{
				land: [ringToPath(circle(0, 0, ISLAND_RADIUS_M), FRAME.quantumM, 0)],
				relief: fantasyPack.relief.map((cls: ReliefClass) => ({
					cls,
					outline:
						cls.id === 'lowland' ? [ringToPath(circle(0, 0, LOW_RADIUS_M), FRAME.quantumM, 0)] : [],
				})),
				generator: terrainGenerator,
				frame: FRAME,
				metersPerMm: METERS_PER_MM,
			},
			new HeightCache(),
		);
		const rivers = watercourses(inputFor({}, basin), new WatercourseCache()).courses;
		const before = groundReader(basin);
		const after = groundReader(carved(basin, rivers, options, new RiverCache()));
		const isLow = (x: number, y: number) => Math.hypot(x, y) < LOW_RADIUS_M;

		/** The most the ground changes from cell to cell along a line across a course at one of its points. */
		function steepestAcross(points: number[][], i: number): number {
			const [ax = 0, ay = 0] = points[i - 1] ?? [];
			const [x = 0, y = 0] = points[i] ?? [];
			const [bx = 0, by = 0] = points[i + 1] ?? [];
			const length = Math.hypot(bx - ax, by - ay) || 1;
			const heightAt = (cell: number) =>
				after.heightAt(
					x - ((by - ay) / length) * cell * CELL_M,
					y + ((bx - ax) / length) * cell * CELL_M,
				);
			const reach = Math.ceil((VALLEY_M * 1.5) / CELL_M);
			let steepest = 0;
			for (let cell = -reach; cell < reach; cell++) {
				steepest = Math.max(steepest, Math.abs(heightAt(cell + 1) - heightAt(cell)));
			}
			return steepest;
		}

		it('runs on in a valley about as gentle as any other', () => {
			const past: number[] = [];
			const elsewhere: number[] = [];
			for (const river of rivers) {
				const points = pointsOf(river);
				let beenLow = false;
				points.forEach(([x = 0, y = 0], i) => {
					beenLow ||= isLow(x, y);
					const height = before.heightAt(x, y);
					if (isLow(x, y) || height < PLAIN_ABOVE_M || height > PLAIN_BELOW_M) return;
					if (i > 0 && (river.halves[i] ?? 0) > 0) {
						(beenLow ? past : elsewhere).push(steepestAcross(points, i));
					}
				});
			}
			const typical = (steps: number[]) =>
				steps.sort((a, b) => a - b)[Math.floor(steps.length / 2)] ?? 0;
			expect(past.length).toBeGreaterThan(20);
			expect(elsewhere.length).toBeGreaterThan(20);
			expect(typical(past)).toBeLessThan(typical(elsewhere) * 1.4);
		});

		it('lets a wide valley run on across the border of a tile', () => {
			// The widest water, far below the plain, runs along a border 3 mm west of it.
			const POINTS = 41;
			const along = (value: number) => new Float64Array(POINTS).fill(value);
			const x = T * CELL_M - 3 * METERS_PER_MM;
			const river: Watercourse = {
				course: Float64Array.from({ length: POINTS * 2 }, (_, k) =>
					k % 2 === 0 ? x : (k - POINTS) * CELL_M,
				),
				halves: along(WIDEST_M / 2),
				levels: along(0),
				beds: along(watercourseGenerator.depthM),
				drops: along(watercourseGenerator.valleyDropM),
				spreads: along(3),
			};
			const lowered = groundReader(carved(ground, [river], options, new RiverCache()));
			const cutAt = (cell: number) =>
				read.heightAt((cell + 0.5) * CELL_M, 0) - lowered.heightAt((cell + 0.5) * CELL_M, 0);
			const [west, beside, east] = [cutAt(T - 2), cutAt(T - 1), cutAt(T)];
			expect(east).toBeGreaterThan(10);
			expect(beside - east).toBeLessThan((west - beside) * 1.5);
		});

		it('widens no valley of a world without low ground', () => {
			expect(rivers.some(({ spreads }) => spreads !== undefined)).toBe(true);
			for (const { spreads } of courses) expect(spreads).toBeUndefined();
		});

		it('gives what a fresh carve gives when one of its rivers dries up', () => {
			const cache = new RiverCache();
			carved(basin, rivers, options, cache);
			for (const dry of rivers.filter(({ spreads }) => spreads).slice(0, 4)) {
				const flowing = rivers.filter((river) => river !== dry);
				const kept = carved(basin, flowing, options, cache);
				for (const [id, tile] of carved(basin, flowing, options, new RiverCache()).tiles) {
					expect(kept.tiles.get(id)?.heights, id).toEqual(tile.heights);
				}
			}
		});
	});

	it('is the ground itself where there are no courses', () => {
		expect(carved(ground, [], options, new RiverCache())).toBe(ground);
	});
});
