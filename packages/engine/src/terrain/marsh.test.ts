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
import { groundReader, HeightCache, type Heights, heightfield, maxHeightM } from './heightfield';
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

function watershedOn(ground: Heights, cache = new WatercourseCache()): Watershed {
	return watercourses(
		{
			ground,
			generator: watercourseGenerator,
			climate: { ...climateGenerator, latitudeDeg: 45, spanDeg: 0 },
			extent: EXTENT,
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

const inland = groundOf({ marsh: disc(INLAND_AT) });
const inlandShed = watershedOn(inland);
const coastal = groundOf({ marsh: disc(COASTAL_AT) });
const coastalShed = watershedOn(coastal);

describe('a marsh', () => {
	it('fills with channels and ponds, and only ground that holds water does', () => {
		const water = standing(inlandShed);
		expect(water.length).toBeGreaterThan(20);
		const read = groundReader(inland);
		for (const each of water) {
			for (const [x, y] of pointsOf(each)) expect(read.marshAt(x, y)).toBeGreaterThan(0);
		}
		const dry = watershedOn(groundOf({ lowland: disc(INLAND_AT) }));
		expect(dry.water).toBe(dry.courses);
	});

	it('is no river: what a name may hold on to leaves its water out', () => {
		expect(inlandShed.water.slice(0, inlandShed.courses.length)).toEqual(inlandShed.courses);
		for (const each of standing(inlandShed)) expect(inlandShed.courses).not.toContain(each);
	});

	it('marks its own water, and no river’s, as held by a marsh', () => {
		for (const each of standing(inlandShed)) expect(each.marsh).toBe(true);
		for (const each of inlandShed.courses) expect(each.marsh).toBeUndefined();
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

	it('lets channels out into the sea, each past the shore by more than its width', () => {
		const read = groundReader(coastal);
		const mouths = standing(coastalShed).filter((each) => {
			const [x, y] = pointsOf(each).at(-1) ?? [0, 0];
			return read.inlandAt(x, y) < 0;
		});
		expect(mouths.length).toBeGreaterThan(0);
		const clear = mouths.filter((each) => {
			const [x, y] = pointsOf(each).at(-1) ?? [0, 0];
			return read.inlandAt(x, y) < -(each.halves.at(-1) ?? 0) / coastal.cellM;
		});
		// One in a narrow inlet ends in the middle of it, however near its shores are.
		expect(clear.length).toBeGreaterThan(mouths.length * 0.8);
	});

	it('never lets water rise along its way, and keeps a pond level', () => {
		for (const { levels, drops } of standing(coastalShed)) {
			for (let k = 1; k < levels.length; k++) {
				expect(levels[k] ?? 0).toBeLessThanOrEqual(levels[k - 1] ?? 0);
			}
			expect(drops.every((drop) => drop === 0)).toBe(true);
		}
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
