import type { Ring } from '@map/scene';
import { ClipType, type Paths64 } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type AreaShape, roomOf } from './area-room';
import { ringToPath } from './geometry';
import type { NamedArea } from './named-area';
import {
	type AreaHeld,
	type EntitySeed,
	landAreaM2,
	type Nameable,
	PLACES,
	PlaceCache,
	type Pointing,
	paintedGrounds,
	placesOf,
	thingsAt,
	UNNAMED,
	unnamedThings,
	zonesShown,
} from './places';
import { apply } from './surface';
import type { Watercourse } from './terrain/watercourses';
import { circle, FRAME, METERS_PER_MM } from './test-fixtures';
import { type Zone, ZoneCache, zoneAreas } from './zones';

const NEAR_M = PLACES.nearMm * METERS_PER_MM;
const ISLAND_M = 600_000;
const LAKE = { x: 300_000, y: 0, radius: 80_000 };
const FOREST = { x: -250_000, y: 0, radius: 100_000 };
const RANGE = { x: 0, y: -300_000, radius: 120_000 };
const OPEN_SEA = { x: 2_000_000, y: 0 };
const pointing: Pointing = { reachM: 5_000, stepM: 1_000 };

function union(...rings: Ring[]): Paths64 {
	return apply(
		ClipType.Union,
		rings.map((ring) => ringToPath(ring, FRAME.quantumM, 0)),
		[],
	);
}

function less(outline: Paths64, ...rings: Ring[]): Paths64 {
	return apply(
		ClipType.Difference,
		outline,
		rings.map((ring) => ringToPath(ring, FRAME.quantumM, 0)),
	);
}

/** A course running east along a line, dry over its first stretch and widening after it. */
function courseAlong(y: number, fromX = -500_000, toX = -100_000): Watercourse {
	const POINTS = 41;
	const DRY = 5;
	const course = new Float64Array(POINTS * 2);
	const halves = new Float64Array(POINTS);
	for (let i = 0; i < POINTS; i++) {
		course[i * 2] = fromX + ((toX - fromX) * i) / (POINTS - 1);
		course[i * 2 + 1] = y;
		halves[i] = i < DRY ? 0 : 400 + 40 * i;
	}
	const level = new Float64Array(POINTS);
	return { course, halves, levels: level, beds: level, drops: level };
}

/** An island with a lake, a forest and a range on it, and a river in its south. */
function island(parts: Partial<Nameable> = {}): Nameable {
	return {
		land: less(union(circle(0, 0, ISLAND_M)), circle(LAKE.x, LAKE.y, LAKE.radius)),
		relief: [{ classId: 'mountains', outline: union(circle(RANGE.x, RANGE.y, RANGE.radius)) }],
		cover: [{ classId: 'forest', outline: union(circle(FOREST.x, FOREST.y, FOREST.radius)) }],
		courses: [courseAlong(350_000)],
		zones: [],
		polities: [],
		points: [],
		frame: FRAME,
		metersPerMm: METERS_PER_MM,
		...parts,
	};
}

const seeds: EntitySeed[] = [
	{ id: 'e_land', type: 'landmass', x: -100_000, y: 200_000 },
	{ id: 'e_lake', type: 'water-body', x: LAKE.x, y: LAKE.y },
	{ id: 'e_sea', type: 'water-body', x: OPEN_SEA.x, y: OPEN_SEA.y },
	{ id: 'e_range', type: 'relief', x: RANGE.x, y: RANGE.y },
	{ id: 'e_forest', type: 'cover-area', x: FOREST.x, y: FOREST.y },
	{ id: 'e_river', type: 'watercourse', x: -200_000, y: 350_000 },
];

function placed(
	nameable: Nameable,
	named: readonly EntitySeed[] = seeds,
	cache = new PlaceCache(),
) {
	return Object.fromEntries(placesOf(named, nameable, cache).map((place) => [place.id, place]));
}

describe('where a name stands', () => {
	it('holds on at its seed while its thing stands there', () => {
		const places = placed(island());
		expect(places.e_land).toMatchObject({
			id: 'e_land',
			x: -100_000,
			y: 200_000,
			thing: { type: 'landmass' },
		});
		expect(places.e_lake?.thing).toEqual({ type: 'water-body', body: 'lake' });
		expect(places.e_sea?.thing).toEqual({ type: 'water-body', body: 'sea' });
		expect(places.e_range?.thing).toEqual({ type: 'relief', classId: 'mountains' });
		expect(places.e_forest?.thing).toEqual({ type: 'cover-area', classId: 'forest' });
		expect(places.e_river).toMatchObject({
			id: 'e_river',
			x: -200_000,
			y: 350_000,
			thing: { type: 'watercourse' },
		});
	});

	it('says what ground or water its thing covers, and how large that is', () => {
		const places = placed(island());
		/** A circle is a ring of straight sides, a little inside it, on whole units. */
		const near = (value: number | undefined, wanted: number) =>
			expect(Math.abs((value ?? 0) / wanted - 1)).toBeLessThan(0.01);
		const boxOf = ({ x, y, radius }: typeof LAKE) => [
			x - radius,
			y - radius,
			x + radius,
			y + radius,
		];
		const discM2 = (radius: number) => Math.PI * radius ** 2;
		for (const [id, circled] of [
			['e_lake', LAKE],
			['e_forest', FOREST],
			['e_range', RANGE],
		] as const) {
			const { covers, areaM2 } = places[id] ?? {};
			const box = [covers?.minX, covers?.minY, covers?.maxX, covers?.maxY];
			for (const [k, edge] of boxOf(circled).entries())
				expect(Math.abs((box[k] ?? 0) - edge)).toBeLessThan(circled.radius * 0.01);
			near(areaM2, discM2(circled.radius));
		}
		// The lake is no part of the land it lies in.
		near(places.e_land?.areaM2, discM2(ISLAND_M) - discM2(LAKE.radius));
		near(places.e_land?.covers?.maxX, ISLAND_M);
		// A river begins where its water does, and has a length in place of an area.
		expect(places.e_river?.covers?.maxX).toBe(-100_000);
		expect(places.e_river?.covers?.minX).toBeGreaterThan(-500_000);
		near(places.e_river?.lengthM, -100_000 - (places.e_river?.covers?.minX ?? 0));
		// Open water has no shore to end at: the box is that of the name's reach.
		expect(places.e_sea?.covers?.minX).toBeLessThan(OPEN_SEA.x);
		expect(places.e_sea?.areaM2).toBeUndefined();
		near(landAreaM2(island().land, FRAME.quantumM), discM2(ISLAND_M) - discM2(LAKE.radius));
	});

	it('calls a named thing the largest only where no other, named or not, is larger', () => {
		const largest = (parts: Partial<Nameable>) =>
			Object.values(placed(island(parts)))
				.filter((place) => place.largest)
				.map(({ id }) => id);
		// The only land, lake and river there are.
		expect(largest({})).toEqual([]);
		const shorter = courseAlong(-450_000, -300_000, -100_000);
		const islet = circle(1_500_000, 0, LAKE.radius);
		const land = less(union(circle(0, 0, ISLAND_M), islet), circle(LAKE.x, LAKE.y, LAKE.radius));
		expect(largest({ land, courses: [shorter, courseAlong(350_000)] })).toEqual([
			'e_land',
			'e_river',
		]);
		const wider = union(circle(0, 0, ISLAND_M), circle(-2_000_000, 0, ISLAND_M * 1.5));
		const longer = courseAlong(-450_000, -550_000, 300_000);
		expect(largest({ land: wider, courses: [longer, courseAlong(350_000)] })).toEqual([]);
	});

	it('keeps a lake’s name when the lake is opened to the sea: it is the sea’s now', () => {
		const channel = Float64Array.from([
			LAKE.x,
			-20_000,
			ISLAND_M * 1.2,
			-20_000,
			ISLAND_M * 1.2,
			20_000,
			LAKE.x,
			20_000,
		]);
		const opened = island({
			land: less(union(circle(0, 0, ISLAND_M)), circle(LAKE.x, LAKE.y, LAKE.radius), channel),
		});
		expect(placed(opened).e_lake).toMatchObject({
			id: 'e_lake',
			x: LAKE.x,
			y: LAKE.y,
			thing: { type: 'water-body', body: 'sea' },
		});
	});

	it('stays with a forest that another is painted into, and lets both names stand in it', () => {
		const other: EntitySeed = { id: 'e_other', type: 'cover-area', x: -50_000, y: 0 };
		const apart = island({
			cover: [
				{
					classId: 'forest',
					outline: union(
						circle(FOREST.x, FOREST.y, FOREST.radius),
						circle(other.x, other.y, FOREST.radius * 0.6),
					),
				},
			],
		});
		const merged = island({
			cover: [
				{
					classId: 'forest',
					outline: union(
						circle(FOREST.x, FOREST.y, FOREST.radius),
						circle(other.x, other.y, FOREST.radius * 0.6),
						circle((FOREST.x + other.x) / 2, 0, FOREST.radius * 0.6),
					),
				},
			],
		});
		for (const nameable of [apart, merged]) {
			const places = placed(nameable, [...seeds, other]);
			expect(places.e_forest).toMatchObject({
				x: FOREST.x,
				y: FOREST.y,
				thing: { classId: 'forest' },
			});
			expect(places.e_other).toMatchObject({
				x: other.x,
				y: other.y,
				thing: { classId: 'forest' },
			});
		}
		// One forest now: a pointer anywhere in it finds the name whose seed lies nearer.
		const cache = new PlaceCache();
		placesOf([...seeds, other], merged, cache);
		const cover = (x: number) =>
			thingsAt(cache, x, 0, { ...pointing, only: 'cover-area' })[0]?.entityId;
		expect(cover(FOREST.x - 50_000)).toBe('e_forest');
		expect(cover(other.x + 20_000)).toBe('e_other');
	});

	it('stays with the part its seed lies in when its forest is cut in two', () => {
		const cut = Float64Array.from([
			FOREST.x + 30_000,
			-FOREST.radius * 2,
			FOREST.x + 60_000,
			-FOREST.radius * 2,
			FOREST.x + 60_000,
			FOREST.radius * 2,
			FOREST.x + 30_000,
			FOREST.radius * 2,
		]);
		const halved = island({
			cover: [
				{
					classId: 'forest',
					outline: less(union(circle(FOREST.x, FOREST.y, FOREST.radius)), cut),
				},
			],
		});
		const cache = new PlaceCache();
		expect(placed(halved, seeds, cache).e_forest).toMatchObject({ x: FOREST.x, y: FOREST.y });
		const east = thingsAt(cache, FOREST.x + 80_000, 0, { ...pointing, only: 'cover-area' });
		expect(east).toHaveLength(1);
		expect(east[0]?.entityId).toBeUndefined();
	});

	it('follows a class repainted under it: the name is the place’s, not the class’s', () => {
		const repainted = island({
			cover: [
				{ classId: 'forest', outline: [] },
				{ classId: 'woodland', outline: union(circle(FOREST.x, FOREST.y, FOREST.radius)) },
			],
		});
		expect(placed(repainted).e_forest?.thing).toEqual({ type: 'cover-area', classId: 'woodland' });
	});

	it('moves to the nearest of its kind within reach when its own thing is gone', () => {
		const NEARBY_M = NEAR_M * 0.6;
		const beside = island({
			cover: [
				{
					classId: 'forest',
					outline: union(circle(FOREST.x + FOREST.radius + NEARBY_M, FOREST.y, FOREST.radius)),
				},
			],
		});
		const moved = placed(beside).e_forest;
		expect(moved?.thing).toEqual({ type: 'cover-area', classId: 'forest' });
		// It stands just inside the forest's nearest edge.
		expect(moved?.x).toBeGreaterThan(FOREST.x + NEARBY_M);
		expect(moved?.x).toBeLessThan(FOREST.x + NEARBY_M + 1_000);
		expect(moved?.y).toBeCloseTo(FOREST.y, 0);
	});

	it('is unplaced when nothing of its kind is near, and placed again when its thing returns', () => {
		const cache = new PlaceCache();
		const bare = island({ cover: [], relief: [], courses: [] });
		const gone = placed(bare, seeds, cache);
		for (const id of ['e_forest', 'e_range', 'e_river']) {
			const seed = seeds.find((candidate) => candidate.id === id);
			expect(gone[id]).toEqual({ id, x: seed?.x, y: seed?.y });
		}
		expect(gone.e_land?.thing).toBeDefined();
		const back = placed(island(), seeds, cache);
		expect(back).toEqual(placed(island()));
	});

	it('leaves a land name unplaced where the sea has taken the land, and a sea name where land has', () => {
		const shrunk = island({ land: union(circle(ISLAND_M, 0, 100_000)) });
		expect(placed(shrunk).e_land?.thing).toBeUndefined();
		const filled = island({ land: union(circle(0, 0, ISLAND_M), circle(OPEN_SEA.x, 0, 300_000)) });
		expect(placed(filled).e_sea?.thing).toBeUndefined();
		expect(placed(filled).e_lake?.thing).toBeUndefined();
	});

	it('holds a river by the nearest water within reach, and lets go when it dries up or strays', () => {
		const shifted = island({ courses: [courseAlong(350_000 + NEAR_M * 0.5)] });
		expect(placed(shifted).e_river).toMatchObject({
			id: 'e_river',
			x: -200_000,
			y: 350_000 + NEAR_M * 0.5,
			thing: { type: 'watercourse' },
		});
		const strayed = island({ courses: [courseAlong(350_000 + NEAR_M * 1.5)] });
		expect(placed(strayed).e_river?.thing).toBeUndefined();
		const dry = courseAlong(350_000);
		dry.halves.fill(0);
		expect(placed(island({ courses: [dry] })).e_river?.thing).toBeUndefined();
	});

	it('takes the nearer of two rivers, and no dry valley for a river', () => {
		const near = courseAlong(350_000 + NEAR_M * 0.3);
		const far = courseAlong(350_000 - NEAR_M * 0.6);
		for (const courses of [
			[near, far],
			[far, near],
		]) {
			expect(placed(island({ courses })).e_river?.y).toBe(350_000 + NEAR_M * 0.3);
		}
		// Above its source a course is a dry valley: a seed at its head is far from any water.
		const HEAD_X = -600_000;
		const atHead: EntitySeed = { id: 'e_head', type: 'watercourse', x: HEAD_X, y: 350_000 };
		const held = placed(island({ courses: [courseAlong(350_000, HEAD_X)] }), [atHead]).e_head;
		expect(held?.thing).toBeUndefined();
	});

	it('keeps each hold while what it reads stands, and looks up only what a change touches', () => {
		const cache = new PlaceCache();
		const first = island();
		placesOf(seeds, first, cache);
		expect(cache.looked).toBe(seeds.length);
		placesOf(seeds, { ...first }, cache);
		expect(cache.looked).toBe(seeds.length);
		// Another forest: only the name on the cover layer is looked up again.
		placesOf(
			seeds,
			{ ...first, cover: [{ classId: 'forest', outline: union(circle(0, 0, 50_000)) }] },
			cache,
		);
		expect(cache.looked).toBe(seeds.length + 1);
		// A seed moved is looked up; a name gone is forgotten.
		const [land, ...rest] = seeds;
		placesOf([{ ...(land as EntitySeed), x: 0 }], first, cache);
		expect(cache.looked).toBe(seeds.length + 2);
		expect(cache.held.size).toBe(1);
		expect(rest).toHaveLength(seeds.length - 1);
	});

	it('gives what a fresh lookup gives, whatever was looked up before', () => {
		const worlds = [
			island(),
			island({ cover: [], courses: [] }),
			island({ land: union(circle(0, 0, ISLAND_M)) }),
			island({ land: union(circle(ISLAND_M, 0, 200_000)), relief: [] }),
			island({ courses: [courseAlong(350_000 + NEAR_M * 0.5), courseAlong(100_000)] }),
		];
		const SPAN_M = ISLAND_M * 1.5;
		const seed = fc.record({
			id: fc.constantFrom('e_1', 'e_2', 'e_3', 'e_4'),
			type: fc.constantFrom(
				...(['landmass', 'water-body', 'watercourse', 'relief', 'cover-area'] as const),
			),
			x: fc.integer({ min: -SPAN_M, max: SPAN_M }).map((x) => x - (x % FRAME.quantumM)),
			y: fc.integer({ min: -SPAN_M, max: SPAN_M }).map((y) => y - (y % FRAME.quantumM)),
		});
		const step = fc.record({
			world: fc.integer({ min: 0, max: worlds.length - 1 }),
			seeds: fc.uniqueArray(seed, { selector: ({ id }) => id, maxLength: 4 }),
		});
		fc.assert(
			fc.property(fc.array(step, { minLength: 1, maxLength: 6 }), (steps) => {
				const cache = new PlaceCache();
				for (const { world, seeds: named } of steps) {
					const nameable = worlds[world] as Nameable;
					expect(placesOf(named, nameable, cache)).toEqual(
						placesOf(named, nameable, new PlaceCache()),
					);
				}
			}),
		);
	});
});

describe('what a pointer is over', () => {
	const cache = new PlaceCache();
	const world = island({
		cover: [
			{
				classId: 'forest',
				outline: less(
					union(circle(FOREST.x, FOREST.y, FOREST.radius), circle(-200_000, 350_000, 60_000)),
					circle(FOREST.x, FOREST.y, 20_000),
				),
			},
		],
		relief: [{ classId: 'hills', outline: union(circle(-200_000, 350_000, 90_000)) }],
	});
	placesOf(seeds, world, cache);
	const at = (x: number, y: number, how: Partial<Pointing> = {}) =>
		thingsAt(cache, x, y, { ...pointing, ...how });

	it('finds nothing before anything is derived', () => {
		expect(thingsAt(new PlaceCache(), 0, 0, pointing)).toEqual([]);
	});

	it('lists everything at a point, uppermost first: a river over forest over hills over the land', () => {
		const found = at(-200_000, 350_000 + 2_000);
		expect(found.map(({ thing }) => thing)).toEqual([
			{ type: 'watercourse' },
			{ type: 'cover-area', classId: 'forest' },
			{ type: 'relief', classId: 'hills' },
			{ type: 'landmass' },
		]);
		// A name given to the river would hold on to its water, not to where the pointer was.
		expect(found[0]).toMatchObject({ x: -200_000, y: 350_000, entityId: 'e_river' });
		expect(found[3]).toMatchObject({ x: -200_000, y: 352_000, entityId: 'e_land' });
	});

	it('takes a river only within reach of its water', () => {
		const half = 400 + 40 * 30;
		expect(at(-200_000, 350_000 + half + 4_000)[0]?.thing.type).toBe('watercourse');
		expect(at(-200_000, 350_000 + half + 6_000)[0]?.thing.type).not.toBe('watercourse');
	});

	it('finds the lake inside the land and the sea off it, and no land under either', () => {
		expect(at(LAKE.x, LAKE.y).map(({ thing }) => thing)).toEqual([
			{ type: 'water-body', body: 'lake' },
		]);
		expect(at(LAKE.x, LAKE.y)[0]?.entityId).toBe('e_lake');
		expect(at(OPEN_SEA.x, OPEN_SEA.y)).toMatchObject([
			{ thing: { type: 'water-body', body: 'sea' }, entityId: 'e_sea' },
		]);
	});

	it('gives a sea’s name only the water within its reach, wider the farther from shore', () => {
		const shoreM = OPEN_SEA.x - ISLAND_M;
		const reachM = Math.min(PLACES.seaReachMostMm * METERS_PER_MM, shoreM * PLACES.seaReachOfShore);
		expect(at(OPEN_SEA.x + reachM * 0.9, 0)[0]?.entityId).toBe('e_sea');
		expect(at(OPEN_SEA.x + reachM * 1.1, 0)[0]?.entityId).toBeUndefined();
		// Its outline is that reach, less the land that lies in it.
		const [sea] = at(OPEN_SEA.x, OPEN_SEA.y);
		const xs = (sea?.rings ?? []).flatMap((ring) => Array.from(ring).filter((_, k) => k % 2 === 0));
		expect(Math.max(...xs)).toBeCloseTo(OPEN_SEA.x + reachM, -3);
		expect(Math.min(...xs)).toBeGreaterThanOrEqual(Math.min(OPEN_SEA.x - reachM, ISLAND_M) - 1_000);
		// Close in, a bay's worth: never less than the least.
		const [inshore] = at(ISLAND_M + 10_000, 0);
		const inshoreXs = (inshore?.rings ?? []).flatMap((ring) =>
			Array.from(ring).filter((_, k) => k % 2 === 0),
		);
		expect(Math.max(...inshoreXs)).toBeCloseTo(
			ISLAND_M + 10_000 + PLACES.seaReachLeastMm * METERS_PER_MM,
			-3,
		);
	});

	it('outlines a landmass with its lakes and a forest with its clearings', () => {
		const [land] = at(-100_000, 200_000, { only: 'landmass' });
		expect(land?.rings).toHaveLength(2);
		const [forest] = at(FOREST.x + 50_000, FOREST.y, { only: 'cover-area' });
		expect(forest?.rings).toHaveLength(2);
		// A river is a line along its water, from its source down.
		const [river] = at(-200_000, 350_000);
		expect(river?.rings).toEqual([]);
		expect(river?.lines).toHaveLength(1);
		const line = river?.lines[0] ?? new Float64Array();
		expect(line[0]).toBeGreaterThan(-500_000);
		expect(line[line.length - 2]).toBe(-100_000);
	});

	it('thins an outline to the step asked for, and never to nothing', () => {
		const points = (stepM: number) =>
			at(-100_000, 200_000, { only: 'landmass', stepM })[0]?.rings[0]?.length ?? 0;
		expect(points(200_000)).toBeLessThan(points(1_000));
		expect(points(ISLAND_M * 10)).toBeGreaterThanOrEqual(6);
	});

	it('finds only the kind asked for', () => {
		expect(at(-200_000, 350_000, { only: 'relief' }).map(({ thing }) => thing.type)).toEqual([
			'relief',
		]);
		expect(at(OPEN_SEA.x, 0, { only: 'landmass' })).toEqual([]);
	});

	it('says which name a thing has: none for one no seed holds on to', () => {
		expect(at(FOREST.x + 50_000, 0, { only: 'cover-area' })[0]?.entityId).toBe('e_forest');
		expect(at(-200_000, 350_000 + 50_000, { only: 'relief' })[0]?.entityId).toBeUndefined();
	});
});

describe('zones among what is named', () => {
	const EXTENT = { minX: -4_000_000, minY: -2_000_000, maxX: 4_000_000, maxY: 2_000_000 };
	const WIDE = { x: -250_000, y: 0, radius: 300_000 };
	const GLADE = { x: FOREST.x, y: FOREST.y, radius: 40_000 };
	const OFFSHORE = { x: 900_000, y: 0, radius: 150_000 };
	let nextStroke = 0;
	const ground = (
		id: string,
		...discs: { x: number; y: number; radius: number; adds?: boolean }[]
	): Zone => ({
		id,
		classId: 'area',
		ops: discs.map(({ x, y, radius, adds = true }) => {
			nextStroke += 1;
			return { id: `zop_${nextStroke}`, shape: [circle(x, y, radius)], adds };
		}),
	});
	const zones = (...painted: Zone[]): NamedArea[] =>
		zoneAreas(
			painted,
			{ frame: FRAME, extent: EXTENT, metersPerMm: METERS_PER_MM },
			new ZoneCache(),
		);
	const AREA = { type: 'zone', classId: 'area' };

	it('places a zone’s name where its ground is roomiest, after the names seeds hold', () => {
		const world = island({ zones: zones(ground('z_wide', WIDE), ground('z_gone')) });
		const places = placesOf(seeds, world, new PlaceCache());
		expect(places.map(({ id }) => id)).toEqual([...seeds.map(({ id }) => id), 'z_wide', 'z_gone']);
		const [wide, gone] = places.slice(-2);
		expect(wide?.thing).toEqual(AREA);
		expect(wide?.x).toBeCloseTo(WIDE.x, -4);
		expect(wide?.y).toBeCloseTo(WIDE.y, -4);
		// A zone with no ground names nothing: it is listed, never dropped.
		expect(gone).toEqual({ id: 'z_gone', x: 0, y: 0 });
	});

	it('is found under cover and relief and over the land, each zone under its own name', () => {
		const cache = new PlaceCache();
		placesOf(seeds, island({ zones: zones(ground('z_wide', WIDE)) }), cache);
		const inForest = thingsAt(cache, FOREST.x, FOREST.y, pointing);
		expect(inForest.map(({ thing }) => thing)).toEqual([
			{ type: 'cover-area', classId: 'forest' },
			AREA,
			{ type: 'landmass' },
		]);
		expect(inForest[1]?.entityId).toBe('z_wide');
		// On bare land the zone is what is meant first.
		const bare = thingsAt(cache, WIDE.x, WIDE.y + 200_000, pointing);
		expect(bare.map(({ thing }) => thing.type)).toEqual(['zone', 'landmass']);
		// A name put here would stand at the very point pointed at.
		expect(bare[0]).toMatchObject({ entityId: 'z_wide', x: WIDE.x, y: WIDE.y + 200_000 });
		expect(thingsAt(cache, WIDE.x, WIDE.y - WIDE.radius - 50_000, pointing)[0]?.thing.type).toBe(
			'landmass',
		);
	});

	it('covers every part of its ground, however far apart, and is as large as they are together', () => {
		const apart = zones(ground('z_two', WIDE, OFFSHORE));
		const [two] = placesOf([], island({ zones: apart }), new PlaceCache());
		const left = Math.min(WIDE.x - WIDE.radius, OFFSHORE.x - OFFSHORE.radius);
		const right = Math.max(WIDE.x + WIDE.radius, OFFSHORE.x + OFFSHORE.radius);
		expect(Math.abs((two?.covers?.minX ?? 0) - left)).toBeLessThan(WIDE.radius * 0.02);
		expect(Math.abs((two?.covers?.maxX ?? 0) - right)).toBeLessThan(WIDE.radius * 0.02);
		const wanted = Math.PI * (WIDE.radius ** 2 + OFFSHORE.radius ** 2);
		expect(Math.abs((two?.areaM2 ?? 0) / wanted - 1)).toBeLessThan(0.02);
	});

	it('lies over water as over land', () => {
		const cache = new PlaceCache();
		placesOf([], island({ zones: zones(ground('z_offshore', OFFSHORE)) }), cache);
		expect(
			thingsAt(cache, OFFSHORE.x, OFFSHORE.y, pointing).map(({ thing }) => thing.type),
		).toEqual(['zone', 'water-body']);
	});

	it('finds every zone a point lies in, the smallest first, and of equals the first by id', () => {
		const cache = new PlaceCache();
		const world = island({
			zones: zones(
				ground('z_wide', WIDE),
				ground('z_glade', GLADE),
				ground('z_b', { ...GLADE, radius: 60_000 }),
				ground('z_a', { ...GLADE, radius: 60_000 }),
			),
		});
		placesOf([], world, cache);
		const found = thingsAt(cache, GLADE.x, GLADE.y, { ...pointing, only: 'zone' });
		expect(found.map(({ entityId }) => entityId)).toEqual(['z_glade', 'z_a', 'z_b', 'z_wide']);
		expect(
			thingsAt(cache, WIDE.x + 200_000, WIDE.y, { ...pointing, only: 'zone' }).map(
				({ entityId }) => entityId,
			),
		).toEqual(['z_wide']);
	});

	it('outlines a zone by every ring of its ground, and is not found in a hole of it', () => {
		const cache = new PlaceCache();
		const parted = ground(
			'z_parted',
			WIDE,
			{ ...WIDE, radius: 80_000, adds: false },
			{ x: 1_200_000, y: 400_000, radius: 100_000 },
		);
		placesOf([], island({ zones: zones(parted) }), cache);
		const [found] = thingsAt(cache, WIDE.x + 200_000, WIDE.y, { ...pointing, only: 'zone' });
		expect(found?.rings).toHaveLength(3);
		expect(found?.lines).toEqual([]);
		expect(thingsAt(cache, WIDE.x, WIDE.y, { ...pointing, only: 'zone' })).toEqual([]);
		// The part far off is the same zone.
		expect(thingsAt(cache, 1_200_000, 400_000, { ...pointing, only: 'zone' })[0]?.entityId).toBe(
			'z_parted',
		);
		const coarse = thingsAt(cache, 1_200_000, 400_000, {
			...pointing,
			only: 'zone',
			stepM: 100_000,
		})[0];
		expect(coarse?.rings.reduce((points, ring) => points + ring.length, 0)).toBeLessThan(
			found?.rings.reduce((points, ring) => points + ring.length, 0) ?? 0,
		);
	});

	it('lists every zone that has ground, each with its outline, and none before a derive', () => {
		expect(zonesShown(new PlaceCache(), 1_000)).toEqual([]);
		const cache = new PlaceCache();
		const world = island({
			zones: zones(ground('z_wide', WIDE), ground('z_gone'), ground('z_offshore', OFFSHORE)),
		});
		placesOf([], world, cache);
		const shown = zonesShown(cache, 1_000);
		expect(shown.map(({ entityId }) => entityId)).toEqual(['z_wide', 'z_offshore']);
		expect(shown.every(({ rings }) => rings.length === 1)).toBe(true);
		expect(shown[0]).toMatchObject({ thing: AREA });
		// Listed, a zone is where its name stands.
		expect(shown[0]?.x).toBeCloseTo(WIDE.x, -4);
		expect(shown[0]?.y).toBeCloseTo(WIDE.y, -4);
	});

	it('stands a zone’s name where it was put, and its pointer and its listing follow', () => {
		const PUT = { x: WIDE.x + 150_000, y: WIDE.y + 100_000 };
		const cache = new PlaceCache();
		const world = island({ zones: zones({ ...ground('z_wide', WIDE), stand: PUT }) });
		expect(placesOf([], world, cache)).toMatchObject([{ id: 'z_wide', ...PUT, thing: AREA }]);
		expect(zonesShown(cache, 1_000)[0]).toMatchObject(PUT);
		expect(thingsAt(cache, WIDE.x, WIDE.y, { ...pointing, only: 'zone' })[0]).toMatchObject({
			x: WIDE.x,
			y: WIDE.y,
		});
	});

	it('leaves the names seeds hold as they were: a zone is nothing a seed reads', () => {
		const cache = new PlaceCache();
		const before = placesOf(seeds, island(), cache);
		const looked = cache.looked;
		const after = placesOf(
			seeds,
			island({ ...cache.nameable, zones: zones(ground('z', WIDE)) }),
			cache,
		);
		expect(after.slice(0, seeds.length)).toEqual(before);
		expect(cache.looked).toBe(looked);
	});
});

describe('the ground a painted area’s name is set across', () => {
	const ISLE_M = 220_000;
	const WEST = { x: -250_000, y: 0 };
	const EAST = { x: 250_000, y: 0 };
	const BAND = { fromX: -400_000, toX: 400_000, halfM: 80_000 };
	const band = Float64Array.from([
		BAND.fromX,
		-BAND.halfM,
		BAND.toX,
		-BAND.halfM,
		BAND.toX,
		BAND.halfM,
		BAND.fromX,
		BAND.halfM,
	]);
	const isles = union(circle(WEST.x, WEST.y, ISLE_M), circle(EAST.x, EAST.y, ISLE_M));
	const CLEARING = { x: WEST.x, y: 0, radius: 40_000 };
	const LAKE_IN = { x: EAST.x, y: 0, radius: 30_000 };
	const FAR = { x: 0, y: 2_000_000 };
	/** Cells of the room a test lays: about a hundred across the band. */
	const ROOM_CELL_M = 8_000;
	/** The ground a name had before: what it keeps where nothing painted lies under it. */
	const OWN: AreaShape = {
		key: 'own',
		rings: [],
		bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
	};

	/** The ground each name of a forest is set across, holding on at each point; none where it keeps its own. */
	function grounds(
		painted: Paths64 | undefined,
		land: Paths64,
		points: readonly { x: number; y: number }[],
		cache: PlaceCache,
	): (AreaShape | undefined)[] {
		const held: AreaHeld[] = points.map((at, k) => ({
			id: `e_${k}`,
			thing: { type: 'cover-area', classId: 'forest' },
			...at,
			shape: OWN,
		}));
		const cover = new Map(painted ? [['forest', painted]] : []);
		return paintedGrounds(held, { relief: new Map(), cover }, land, FRAME.quantumM, cache).map(
			({ shape }) => (shape === OWN ? undefined : shape),
		);
	}

	/** What a shape lays out: the room on its grid, cell for cell. */
	const laid = (shape: AreaShape | undefined) => {
		if (!shape) return undefined;
		const { depth, areaM2, columns, rows } = roomOf(shape, FRAME.quantumM, ROOM_CELL_M);
		return { bounds: shape.bounds, columns, rows, areaM2, depth: Array.from(depth) };
	};

	it('gives each piece of an area the sea cuts in two its own ground', () => {
		const forest = union(band);
		const [west, east] = grounds(forest, isles, [WEST, EAST], new PlaceCache());
		expect(west?.bounds.maxX).toBeLessThan(0);
		expect(east?.bounds.minX).toBeGreaterThan(0);
		const cache = new PlaceCache();
		grounds(forest, isles, [WEST], cache);
		expect(grounds(forest, isles, [EAST], cache)[0]?.bounds).toEqual(east?.bounds);
	});

	it('is the area as painted, cut to the land, with its clearings and the lakes in it', () => {
		const forest = less(union(band), circle(CLEARING.x, CLEARING.y, CLEARING.radius));
		const land = less(isles, circle(LAKE_IN.x, LAKE_IN.y, LAKE_IN.radius));
		const north = (x: number) => ({ x, y: BAND.halfM / 2 });
		const [west, east] = grounds(forest, land, [north(WEST.x), north(EAST.x)], new PlaceCache());
		expect(west?.rings).toHaveLength(2);
		expect(east?.rings).toHaveLength(2);
		expect(west?.bounds).toMatchObject({
			minX: BAND.fromX,
			minY: -BAND.halfM,
			maxY: BAND.halfM,
		});
		expect(west?.bounds.maxX).toBeCloseTo(WEST.x + ISLE_M, -4);
	});

	it('is the area as painted where no coast runs through it', () => {
		const forest = union(band);
		const [ground] = grounds(forest, union(circle(0, 0, ISLE_M * 3)), [WEST], new PlaceCache());
		expect(ground?.rings).toEqual(forest);
	});

	it('leaves a name its own ground where no paint of its class lies, or where the sea has the paint', () => {
		const forest = less(union(band), circle(CLEARING.x, CLEARING.y, CLEARING.radius));
		const cache = new PlaceCache();
		expect(grounds(undefined, isles, [WEST], cache)).toEqual([undefined]);
		expect(
			grounds(forest, isles, [CLEARING, { x: 0, y: 0 }, { x: WEST.x, y: BAND.halfM * 2 }], cache),
		).toEqual([undefined, undefined, undefined]);
	});

	it('keeps a cut while the land in its bounds stands, wherever else the land changes', () => {
		const forest = union(band);
		const cache = new PlaceCache();
		const [first] = grounds(forest, isles, [WEST], cache);
		const far = union(circle(FAR.x, FAR.y, ISLE_M));
		expect(grounds(forest, [...isles, ...far], [WEST], cache)[0]).toBe(first);
		// The west isle grown far to the south: the same ring, changed only outside the band.
		const grown = union(
			circle(WEST.x, WEST.y, ISLE_M),
			circle(WEST.x, WEST.y + ISLE_M, ISLE_M),
			circle(EAST.x, EAST.y, ISLE_M),
		);
		expect(laid(grounds(forest, grown, [WEST], cache)[0])).toEqual(laid(first));
		const joined = union(circle(0, 0, ISLE_M * 2));
		const [whole] = grounds(forest, joined, [WEST], cache);
		expect(whole?.bounds).toMatchObject({ minX: BAND.fromX, maxX: BAND.toX });
	});

	it('lays out what a fresh cut lays out, whatever was cut before', () => {
		const westIsle = union(circle(WEST.x, WEST.y, ISLE_M));
		const eastIsle = union(circle(EAST.x, EAST.y, ISLE_M));
		const STRAIT_SHUT_M = 40_000;
		const NORTH_M = 40_000;
		const lands: Paths64[] = [
			[...westIsle, ...eastIsle],
			[...westIsle, ...union(circle(EAST.x - STRAIT_SHUT_M, EAST.y, ISLE_M))],
			union(circle(WEST.x, WEST.y, ISLE_M), circle(EAST.x, EAST.y, ISLE_M)),
			[...less(westIsle, circle(WEST.x, BAND.halfM / 2, LAKE_IN.radius)), ...eastIsle],
			union(circle(0, 0, ISLE_M * 2)),
			[...westIsle, ...eastIsle, ...union(circle(FAR.x, FAR.y, ISLE_M))],
			union(
				circle(WEST.x, WEST.y, ISLE_M),
				circle(WEST.x, WEST.y + ISLE_M, ISLE_M),
				circle(EAST.x, EAST.y, ISLE_M),
			),
			union(circle(0, 0, ISLE_M * 3)),
			[],
		];
		const forest = union(band);
		const paints: Paths64[] = [
			forest,
			less(forest, circle(CLEARING.x, CLEARING.y, CLEARING.radius)),
			apply(ClipType.Union, forest, []),
			union(band.map((v, k) => (k % 2 === 1 ? v - NORTH_M : v))),
			union(band, circle(FAR.x, FAR.y, ISLE_M / 2)),
		];
		const points = [
			WEST,
			EAST,
			{ x: 0, y: 0 },
			{ x: WEST.x, y: BAND.halfM / 2 },
			{ x: EAST.x, y: -BAND.halfM / 2 },
			FAR,
			CLEARING,
		];
		const step = fc.record({
			land: fc.integer({ min: 0, max: lands.length - 1 }),
			painted: fc.integer({ min: 0, max: paints.length - 1 }),
			at: fc.uniqueArray(fc.integer({ min: 0, max: points.length - 1 }), {
				minLength: 1,
				maxLength: 3,
			}),
		});
		fc.assert(
			fc.property(fc.array(step, { minLength: 1, maxLength: 10 }), (steps) => {
				const cache = new PlaceCache();
				for (const { land, painted, at } of steps) {
					const held = at.map((k) => points[k] ?? WEST);
					const ground = (kept: PlaceCache) =>
						grounds(paints[painted], lands[land] ?? [], held, kept).map(laid);
					expect(ground(cache)).toEqual(ground(new PlaceCache()));
				}
			}),
		);
	});
});

describe('what has no name', () => {
	const kinds = (cache: PlaceCache) =>
		unnamedThings(cache).map(({ thing }) =>
			'classId' in thing ? thing.classId : 'body' in thing ? thing.body : thing.type,
		);
	const derived = (nameable: Nameable, named: readonly EntitySeed[] = []) => {
		const cache = new PlaceCache();
		placesOf(named, nameable, cache);
		return cache;
	};
	const WIDE_LAKE_M = 120_000;
	const RIVER = { fromX: -500_000, toX: 0, y: 350_000 };
	/** The island with a lake and a river large enough to be listed. */
	const large = (parts: Partial<Nameable> = {}) =>
		island({
			land: less(union(circle(0, 0, ISLAND_M)), circle(LAKE.x, LAKE.y, WIDE_LAKE_M)),
			courses: [courseAlong(RIVER.y, RIVER.fromX, RIVER.toX)],
			...parts,
		});

	it('lists nothing before anything is derived', () => {
		expect(unnamedThings(new PlaceCache())).toEqual([]);
	});

	it('lists the land, the lake, the river, the range and the forest of a world with no names', () => {
		expect(kinds(derived(large()))).toEqual([
			'landmass',
			'lake',
			'watercourse',
			'mountains',
			'forest',
		]);
	});

	it('lists nothing once each is named, and leaves out exactly what a name holds', () => {
		expect(unnamedThings(derived(large(), seeds))).toEqual([]);
		const withoutLake = seeds.filter(({ id }) => id !== 'e_lake');
		expect(kinds(derived(large(), withoutLake))).toEqual(['lake']);
		const riverOnly = seeds.filter(({ id }) => id === 'e_river');
		expect(kinds(derived(large(), riverOnly))).toEqual(['landmass', 'lake', 'mountains', 'forest']);
	});

	it('gives each a point where a name holds on to that very thing', () => {
		const world = large();
		const listed = unnamedThings(derived(world));
		for (const [index, each] of listed.entries()) {
			// What a pointer finds there, looking for its kind alone, is the thing, with no name.
			const cache = derived(world);
			const [found] = thingsAt(cache, each.x, each.y, { ...pointing, only: each.thing.type });
			expect(found?.thing).toEqual(each.thing);
			expect(found?.entityId).toBeUndefined();
			// A name given at the point takes that one thing off the list and no other.
			const seed = { id: 'e_new', type: each.thing.type, x: each.x, y: each.y } as EntitySeed;
			const after = unnamedThings(derived(world, [seed]));
			expect(after).toEqual(listed.filter((_, k) => k !== index));
		}
	});

	it('gives an area its size on paper in square millimeters, and a river its length in millimeters', () => {
		const [land, lake, river] = unnamedThings(derived(large()));
		const mm2 = (radiusM: number) => (Math.PI * radiusM ** 2) / METERS_PER_MM ** 2;
		const NEAR_SHARE = 0.01;
		expect(Math.abs((land?.sizeMm ?? 0) / mm2(ISLAND_M) - 1)).toBeLessThan(NEAR_SHARE);
		expect(Math.abs((lake?.sizeMm ?? 0) / mm2(WIDE_LAKE_M) - 1)).toBeLessThan(NEAR_SHARE);
		// The course's water runs from its fifth point of 41 to its last.
		const WET_M = ((RIVER.toX - RIVER.fromX) * 36) / 40;
		expect(river?.sizeMm).toBeCloseTo(WET_M / METERS_PER_MM, 3);
		// The river's point is the middle of its water.
		expect(river?.x).toBeCloseTo(RIVER.toX - WET_M / 2, 0);
	});

	it('leaves out an islet, a pond, a brook and a copse too small to ask for a name, and open sea', () => {
		const leastM = Math.sqrt((UNNAMED.leastAreaMm2 * METERS_PER_MM ** 2) / Math.PI);
		const small = leastM * 0.8;
		const ISLET = { x: 1_500_000, y: 0 };
		const world = island({
			land: less(
				union(circle(0, 0, ISLAND_M), circle(ISLET.x, ISLET.y, small)),
				circle(LAKE.x, LAKE.y, small),
			),
			cover: [{ classId: 'forest', outline: union(circle(FOREST.x, FOREST.y, small)) }],
			relief: [],
			courses: [courseAlong(350_000, -500_000, -500_000 + UNNAMED.leastCourseMm * METERS_PER_MM)],
		});
		expect(kinds(derived(world))).toEqual(['landmass']);
	});

	it('lists the things of a kind the largest first', () => {
		const world = island({
			land: union(
				circle(0, 0, 200_000),
				circle(1_500_000, 0, ISLAND_M),
				circle(-1_500_000, 0, 300_000),
			),
			relief: [],
			cover: [],
			courses: [],
		});
		const sizes = unnamedThings(derived(world)).map(({ sizeMm }) => sizeMm);
		expect(sizes).toHaveLength(3);
		expect(sizes).toEqual(sizes.toSorted((a, b) => b - a));
	});

	it('lists, for any islands, only lands large enough, each at a point on its own land', () => {
		const islands = fc.array(
			fc.record({
				x: fc.integer({ min: -3_000_000, max: 3_000_000 }),
				y: fc.integer({ min: -1_500_000, max: 1_500_000 }),
				radius: fc.integer({ min: 20_000, max: 400_000 }),
			}),
			{ minLength: 1, maxLength: 5 },
		);
		fc.assert(
			fc.property(islands, (drawn) => {
				const land = union(...drawn.map(({ x, y, radius }) => circle(x, y, radius)));
				const world = island({ land, relief: [], cover: [], courses: [] });
				const cache = derived(world);
				const listed = unnamedThings(cache);
				for (const each of listed) {
					expect(each.thing).toEqual({ type: 'landmass' });
					expect(each.sizeMm).toBeGreaterThanOrEqual(UNNAMED.leastAreaMm2);
					const [found] = thingsAt(cache, each.x, each.y, { ...pointing, only: 'landmass' });
					expect(found?.thing).toEqual(each.thing);
				}
				// Every drawn island large enough by itself lies in a land that is listed.
				const large = drawn.filter(
					({ radius }) => (Math.PI * radius ** 2) / METERS_PER_MM ** 2 > UNNAMED.leastAreaMm2 * 1.1,
				);
				if (large.length > 0) expect(listed.length).toBeGreaterThan(0);
			}),
			{ numRuns: 40 },
		);
	});
});
