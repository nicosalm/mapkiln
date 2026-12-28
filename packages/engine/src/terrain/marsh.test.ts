import {
	climateGenerator,
	fantasyPack,
	type ReliefClass,
	terrainGenerator,
	watercourseGenerator,
} from '@map/packs';
import type { Paths64 } from 'clipper2-ts';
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
import { type Watercourse, WatercourseCache, type Watershed, watercourses } from './watercourses';

const ISLAND_RADIUS_M = 600_000;
const MARSH_RADIUS_M = 110_000;
const INLAND_AT = { x: 260_000, y: 60_000 };
const COASTAL_AT = { x: -ISLAND_RADIUS_M * 0.93, y: 0 };
const FAR_AT = { x: 0, y: -400_000 };
const EXTENT = {
	minX: -ISLAND_RADIUS_M * 2,
	minY: -ISLAND_RADIUS_M * 2,
	maxX: ISLAND_RADIUS_M * 2,
	maxY: ISLAND_RADIUS_M * 2,
};

const disc = ({ x, y }: { x: number; y: number }, radiusM = MARSH_RADIUS_M): Paths64 => [
	ringToPath(circle(x, y, radiusM), FRAME.quantumM, 0),
];

type Painted = Partial<Record<string, Paths64>>;

function groundOf(painted: Painted, cache = new HeightCache()): Heights {
	return heightfield(
		{
			land: [ringToPath(circle(0, 0, ISLAND_RADIUS_M), FRAME.quantumM, 0)],
			relief: fantasyPack.relief.map((cls: ReliefClass) => ({
				cls,
				outline: painted[cls.id] ?? [],
			})),
			generator: terrainGenerator,
			frame: FRAME,
			metersPerMm: METERS_PER_MM,
		},
		cache,
	);
}

function watershedOn(
	ground: Heights,
	cache = new WatercourseCache(),
	generator = watercourseGenerator,
): Watershed {
	return watercourses(
		{
			ground,
			generator,
			climate: { ...climateGenerator, latitudeDeg: 45, spanDeg: 0 },
			extent: EXTENT,
			plainFloorM: plainFloorM(terrainGenerator),
			maxHeightM: maxHeightM(terrainGenerator),
			seaDepthM: terrainGenerator.seaDepthM,
			frame: FRAME,
			metersPerMm: METERS_PER_MM,
		},
		cache,
	);
}

/** What marshes make beside the rivers. */
const standing = ({ courses, water }: Watershed) => water.slice(courses.length);
const pointsOf = ({ course }: Watercourse) =>
	Array.from(
		{ length: course.length / 2 },
		(_, k) => [course[k * 2] ?? 0, course[k * 2 + 1] ?? 0] as const,
	);
const within = (at: { x: number; y: number }, x: number, y: number, radiusM = MARSH_RADIUS_M) =>
	Math.hypot(x - at.x, y - at.y) <= radiusM;

/** A pond has at most four points. A creek has many more. */
const MOST_BASINS = 4;
const isPond = ({ halves }: Watercourse) => halves.length <= MOST_BASINS;
const pondsOf = (shed: Watershed) => standing(shed).filter(isPond);
const creeksOf = (shed: Watershed) => standing(shed).filter((each) => !isPond(each));
const endOf = (each: Watercourse) => pointsOf(each).at(-1) ?? ([0, 0] as const);

const inland = groundOf({ marsh: disc(INLAND_AT) });
const inlandShed = watershedOn(inland);
const coastal = groundOf({ marsh: disc(COASTAL_AT) });
const coastalShed = watershedOn(coastal);
/** With no rivers, a marsh can only drain to the shore. */
const RAINLESS = { ...watercourseGenerator, flowOfRain: 0 };
const shoreShed = watershedOn(coastal, new WatercourseCache(), RAINLESS);
const PLACES = [
	['inland', inland, inlandShed],
	['on a coast', coastal, coastalShed],
	['on a coast with no rivers', coastal, shoreShed],
] as const;

describe('a marsh', () => {
	it('has creeks and ponds, and a lowland has neither', () => {
		for (const [where, , shed] of PLACES) {
			expect(creeksOf(shed).length, where).toBeGreaterThan(5);
			expect(pondsOf(shed).length, where).toBeGreaterThan(20);
		}
		const dry = watershedOn(groundOf({ lowland: disc(INLAND_AT) }));
		expect(dry.water).toBe(dry.courses);
	});

	it('keeps its creeks and ponds inside its own area', () => {
		for (const [where, ground, shed] of PLACES) {
			const read = groundReader(ground);
			for (const each of standing(shed)) {
				for (const [x, y] of pointsOf(each)) {
					if (read.inlandAt(x, y) > 0) expect(read.marshAt(x, y), where).toBeGreaterThan(0);
				}
			}
		}
	});

	// Regression: channels used to connect random points, which made closed loops and loose ends.
	it('drains every creek into a river, a larger creek, a lake or the sea', () => {
		for (const [where, ground, shed] of PLACES) {
			const read = groundReader(ground);
			const creeks = creeksOf(shed);
			const met = new Map<string, Watercourse[]>();
			for (const each of creeks) {
				for (const [x, y] of pointsOf(each)) {
					const place = `${x},${y}`;
					met.set(place, [...(met.get(place) ?? []), each]);
				}
			}
			for (const creek of creeks) {
				const [x, y] = endOf(creek);
				const intoCreek = (met.get(`${x},${y}`) ?? []).some(
					(other) => other !== creek && (other.halves.at(-1) ?? 0) >= (creek.halves.at(-1) ?? 0),
				);
				const intoRiver = shed.courses.some((river) =>
					pointsOf(river).some(([rx, ry], k) => rx === x && ry === y && (river.halves[k] ?? 0) > 0),
				);
				expect(intoCreek || intoRiver || read.inlandAt(x, y) < 0, `${where}: ${x}, ${y}`).toBe(
					true,
				);
			}
		}
	});

	it('has creeks that never narrow downstream and are no wider than the river they join', () => {
		for (const [where, , shed] of PLACES) {
			for (const creek of creeksOf(shed)) {
				for (let k = 1; k < creek.halves.length; k++) {
					expect(creek.halves[k] ?? 0, where).toBeGreaterThanOrEqual(creek.halves[k - 1] ?? 0);
				}
				const [x, y] = endOf(creek);
				for (const river of shed.courses) {
					pointsOf(river).forEach(([rx, ry], k) => {
						const riverHalfM = river.halves[k] ?? 0;
						// A creek keeps its least width even where the river is thinner than that.
						const leastM = (watercourseGenerator.marsh.creekMm * METERS_PER_MM) / 2;
						if (rx !== x || ry !== y || riverHalfM <= 0) return;
						expect(creek.halves.at(-1) ?? 0).toBeLessThanOrEqual(Math.max(riverHalfM, leastM));
					});
				}
			}
		}
	});

	it('is no river: what a name may hold on to leaves its water out', () => {
		expect(inlandShed.water.slice(0, inlandShed.courses.length)).toEqual(inlandShed.courses);
		for (const each of standing(inlandShed)) expect(inlandShed.courses).not.toContain(each);
	});

	it('marks its own water, and no river’s, as held by a marsh', () => {
		for (const each of standing(inlandShed)) expect(each.marsh).toBe(true);
		for (const each of inlandShed.courses) expect(each.marsh).toBeUndefined();
	});

	it('is soaked under rain that leaves a lowland drier', () => {
		const dry = watershedOn(groundOf({ lowland: disc(INLAND_AT) }));
		const wetAt = ({ moisture }: Watershed) => {
			if (!moisture) throw new Error('land has moisture');
			const { cellM, originI, originJ, width, wetness } = moisture;
			const i = Math.floor(INLAND_AT.x / cellM) - originI;
			const j = Math.floor(INLAND_AT.y / cellM) - originJ;
			return wetness[j * width + i] ?? 0;
		};
		expect(wetAt(inlandShed)).toBe(1);
		expect(wetAt(dry)).toBeLessThan(0.9);
	});

	it('feeds streams: more water leaves it than leaves dry low ground', () => {
		const widest = ({ courses }: Watershed) => {
			let most = 0;
			for (const each of courses) {
				pointsOf(each).forEach(([x, y], k) => {
					const near = within(INLAND_AT, x, y, MARSH_RADIUS_M * 1.6);
					if (near && !within(INLAND_AT, x, y)) most = Math.max(most, each.halves[k] ?? 0);
				});
			}
			return most;
		};
		const dry = watershedOn(groundOf({ lowland: disc(INLAND_AT) }));
		expect(widest(inlandShed)).toBeGreaterThan(widest(dry) * 1.2);
	});

	it('lets creeks out into the sea, each past the shore by more than its width', () => {
		const read = groundReader(coastal);
		const creeks = creeksOf(shoreShed);
		const mouths = creeks.filter((each) => read.inlandAt(...endOf(each)) < 0);
		expect(mouths.length).toBeGreaterThan(3);
		const clear = mouths.filter(
			(each) => read.inlandAt(...endOf(each)) < -(each.halves.at(-1) ?? 0) / coastal.cellM,
		);
		// One in a narrow inlet ends in the middle of it, however near its shores are.
		expect(clear.length).toBeGreaterThan(mouths.length * 0.8);
	});

	it('never lets water rise along its way, and keeps a pond level', () => {
		for (const each of standing(coastalShed)) {
			const { levels, drops } = each;
			for (let k = 1; k < levels.length; k++) {
				expect(levels[k] ?? 0).toBeLessThanOrEqual(levels[k - 1] ?? 0);
			}
			expect(drops.every((drop) => drop === 0)).toBe(true);
			if (isPond(each)) expect(new Set(levels).size).toBe(1);
		}
	});

	it('has ponds but no creeks when its water has no way out', () => {
		const shut = watershedOn(inland, new WatercourseCache(), RAINLESS);
		expect(shut.courses).toEqual([]);
		expect(creeksOf(shut)).toEqual([]);
		expect(pondsOf(shut).length).toBeGreaterThan(20);
	});

	it('is kept as a fresh one is made, and stays the very water it was when another is painted', () => {
		const heights = new HeightCache();
		const cache = new WatercourseCache();
		const first = watershedOn(groundOf({ marsh: disc(COASTAL_AT) }, heights), cache);
		const both = { marsh: [...disc(COASTAL_AT), ...disc(FAR_AT)] };
		const second = watershedOn(groundOf(both, heights), cache);
		const fresh = watershedOn(groundOf(both));
		expect(standing(second)).toEqual(standing(fresh));
		const kept = new Set(standing(second));
		const still = standing(first).filter((each) => kept.has(each));
		expect(still.length).toBeGreaterThan(standing(first).length * 0.9);
	});
});
