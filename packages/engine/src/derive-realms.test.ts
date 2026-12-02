import { atlasStyle, pointGenerator } from '@map/packs';
import { describe, expect, it } from 'vitest';
import type { AreaOp } from './areas';
import { wetOf } from './course-water';
import { createCaches, deriveMap, polityStanding } from './derive';
import {
	archipelagoRealms,
	archipelagoSettlements,
	archipelagoWorld,
	FIXTURE_METERS_PER_MM,
} from './fixtures';
import { type EntitySeed, thingsAt, zonesShown } from './places';
import type { Watercourse } from './terrain/watercourses';
import type { Polity } from './territories';
import { areaOp, input } from './test-derive';
import { circle, op } from './test-fixtures';
import type { Zone } from './zones';

describe('deriveMap with zones', () => {
	const ISLAND_M = 600_000;
	const island = op(circle(0, 0, ISLAND_M));
	const LAND: EntitySeed = { id: 'e_land', type: 'landmass', x: 0, y: 300_000 };
	const FIELD = { x: -150_000, y: 100_000, radius: 120_000 };
	const land = { ...input({ surface: [island] }), entities: [LAND] };
	const field: Zone = {
		id: 'e_field',
		classId: 'area',
		ops: [{ id: 'zop_field', shape: [circle(FIELD.x, FIELD.y, FIELD.radius)], adds: true }],
	};
	const SEVERAL_DERIVES_MS = 30_000;

	it('says where each zone’s name stands, after the names seeds hold', () => {
		const { places } = deriveMap({ ...land, zones: [field] });
		expect(places.map(({ id, thing }) => [id, thing])).toEqual([
			['e_land', { type: 'landmass' }],
			['e_field', { type: 'zone', classId: 'area' }],
		]);
		expect(places[1]?.x).toBeCloseTo(FIELD.x, -4);
		expect(places[1]?.y).toBeCloseTo(FIELD.y, -4);
	});

	it('changes nothing in the terrain: a zone painted, grown or erased leaves every tile the object it was', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const before = deriveMap(land, caches);
		const grown: Zone = {
			...field,
			ops: [
				...field.ops,
				{ id: 'zop_more', shape: [circle(FIELD.x + 200_000, FIELD.y, FIELD.radius)], adds: true },
			],
		};
		const gone: Zone = {
			...grown,
			ops: [...grown.ops, { id: 'zop_all', shape: [circle(0, 0, ISLAND_M * 2)], adds: false }],
		};
		for (const zones of [[field], [grown], [gone], []]) {
			const { scene, places, stats } = deriveMap({ ...land, zones }, caches);
			expect(scene.items).toHaveLength(before.scene.items.length);
			expect(scene.items.every((item, index) => item === before.scene.items[index])).toBe(true);
			expect(scene.sea).toBe(before.scene.sea);
			expect(scene.climate).toBe(before.scene.climate);
			expect(stats.opsReplayed).toBe(0);
			expect(places[0]).toEqual(before.places[0]);
		}
		// One whose ground is all let go is listed with nothing to name.
		expect(deriveMap({ ...land, zones: [gone] }, caches).places[1]).toEqual({
			id: 'e_field',
			x: 0,
			y: 0,
		});
	});

	it('keeps each zone’s area while its strokes stand, as a stage of its own', () => {
		const caches = createCaches();
		let now = 0;
		const clock = () => {
			now += 1;
			return now;
		};
		const { stats } = deriveMap({ ...land, zones: [field] }, caches, clock);
		expect(stats.stageMs?.zones).toBeGreaterThan(0);
		expect(caches.zones.worked).toBe(1);
		deriveMap({ ...land, zones: structuredClone([field]) }, caches);
		expect(caches.zones.worked).toBe(1);
	});

	it('lets a pointer find a zone in what was derived, and lists the zones to show', () => {
		const caches = createCaches();
		deriveMap({ ...land, zones: [field] }, caches);
		const found = thingsAt(caches.places, FIELD.x, FIELD.y, { reachM: 0, stepM: 10_000 });
		expect(found.map(({ thing }) => thing.type)).toEqual(['zone', 'landmass']);
		expect(found[0]?.entityId).toBe('e_field');
		expect(zonesShown(caches.places, 10_000).map(({ entityId }) => entityId)).toEqual(['e_field']);
	});
});

describe('deriveMap with polities', () => {
	const ISLAND_M = 600_000;
	const FAR_M = ISLAND_M * 3;
	const island = op(circle(0, 0, ISLAND_M));
	const WEST: Polity = { id: 'e_west', classId: 'realm', color: 1 };
	const EAST: Polity = { id: 'e_east', classId: 'realm', color: 2 };
	const polities = [EAST, WEST];
	const SEVERAL_DERIVES_MS = 60_000;
	let nextStroke = 0;

	/** A stroke that gives the ground inside a ring through some points to a polity, or to no one. */
	function hold(value: string | null, ...points: (readonly [number, number])[]): AreaOp {
		nextStroke += 1;
		return {
			id: `pol_${nextStroke}`,
			value,
			shape: [Float64Array.from(points.flat())],
			corridorM: 0,
			roughness: 0,
		};
	}

	const box = (left: number, top: number, right: number, bottom: number) =>
		[
			[left, top],
			[right, top],
			[right, bottom],
			[left, bottom],
		] as const;
	/** The island parted down a line a little east of its middle: the west of it, then the east. */
	const halves = [
		hold(WEST.id, ...box(-FAR_M, -FAR_M, 30_000, FAR_M)),
		hold(EAST.id, ...box(30_000, -FAR_M, FAR_M, FAR_M)),
	];
	const land = input({ surface: [island] });
	const held = { ...land, layers: { ...land.layers, political: halves }, polities };
	const holderAt = (caches: ReturnType<typeof createCaches>, x: number, y: number) =>
		thingsAt(caches.places, x, y, { reachM: 0, stepM: 10_000, only: 'polity' }).map(
			({ entityId }) => entityId,
		);

	it('says whose land a tile is where a territory’s edge is near, and nothing deep inside one', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const bare = deriveMap(land, caches).scene;
		const { scene } = deriveMap(held, caches);
		expect(bare.items.some((item) => item.realms)).toBe(false);
		const withRealms = scene.items.filter((item) => item.realms);
		expect(withRealms.length).toBeGreaterThan(10);
		expect(withRealms.length).toBeLessThan(scene.items.length);
		// The ground itself is what it was: a tile that gains realms keeps the arrays it had.
		for (const [index, item] of scene.items.entries()) {
			const before = bare.items[index];
			expect(item.heights).toBe(before?.heights);
			expect(item.inland).toBe(before?.inland);
			if (!item.realms) expect(item.key).toBe(before?.key);
			else expect(item.key).not.toBe(before?.key);
		}
		// A realm's colors are the polities', by the realm's number on its tile.
		for (const { realms } of withRealms) {
			for (const color of realms?.colors ?? []) expect([WEST.color, EAST.color]).toContain(color);
		}
		expect(scene.terrain.realm.colors.length).toBeGreaterThanOrEqual(2);
	});

	it('matches a fresh derive after a stroke of the political layer, and keeps the tiles away from it', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const before = deriveMap(held, caches).scene.items;
		// The east takes a little of the west's land in the north.
		const salient = hold(EAST.id, ...box(-120_000, -420_000, 40_000, -300_000));
		const edited = { ...held, layers: { ...held.layers, political: [...halves, salient] } };
		const after = deriveMap(edited, caches).scene;
		expect(after).toEqual(deriveMap(edited).scene);
		const kept = after.items.filter((item) => before.includes(item));
		expect(kept.length).toBeGreaterThan(after.items.length * 0.8);
		expect(kept.length).toBeLessThan(after.items.length);
		expect(deriveMap(held, caches).scene).toEqual(deriveMap(held).scene);
	});

	it('gives a removed polity’s land to no one, and takes its realm from the tiles', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		deriveMap(held, caches);
		expect(holderAt(caches, 200_000, 0)).toEqual([EAST.id]);
		const { scene, places } = deriveMap({ ...held, polities: [WEST] }, caches);
		expect(holderAt(caches, 200_000, 0)).toEqual([]);
		expect(holderAt(caches, -200_000, 0)).toEqual([WEST.id]);
		expect(places.map(({ id }) => id)).toEqual([WEST.id]);
		for (const { realms } of scene.items) {
			for (const color of realms?.colors ?? []) expect(color).toBe(WEST.color);
		}
		expect(scene).toEqual(deriveMap({ ...held, polities: [WEST] }).scene);
	});

	it('says where each polity’s name stands, after the zones’, and that one with no land names nothing', () => {
		const landless: Polity = { id: 'e_sunk', classId: 'realm', color: 3 };
		const atSea = hold(landless.id, ...box(ISLAND_M * 1.5, 0, ISLAND_M * 1.7, 100_000));
		const zone: Zone = {
			id: 'e_field',
			classId: 'area',
			ops: [{ id: 'zop_field', shape: [circle(-200_000, 0, 80_000)], adds: true }],
		};
		const { places } = deriveMap({
			...held,
			layers: { ...held.layers, political: [...halves, atSea] },
			polities: [EAST, landless, WEST],
			zones: [zone],
		});
		expect(places.map(({ id, thing }) => [id, thing?.type])).toEqual([
			['e_field', 'zone'],
			[EAST.id, 'polity'],
			[landless.id, undefined],
			[WEST.id, 'polity'],
		]);
		const [, east, sunk, west] = places;
		expect(east?.x).toBeGreaterThan(100_000);
		expect(west?.x).toBeLessThan(-100_000);
		// One that holds no land stands in the middle of what was painted for it.
		expect(sunk).toMatchObject({ x: ISLAND_M * 1.6, y: 50_000 });
		expect(east?.thing).toEqual({ type: 'polity', classId: 'realm' });
	});

	it('puts a polity’s name where it was put by hand, while that is on its land', () => {
		const put = { x: -300_000, y: 150_000 };
		const astray = { x: 300_000, y: 150_000 };
		const placed = (stand: { x: number; y: number }) =>
			deriveMap({ ...held, polities: [EAST, { ...WEST, stand }] }).places[1];
		expect(placed(put)).toMatchObject(put);
		expect(placed(astray)?.x).toBeLessThan(0);
	});

	it('lets a pointer find who holds the ground: under a zone painted there, over the land', () => {
		const caches = createCaches();
		const zone: Zone = {
			id: 'e_field',
			classId: 'area',
			ops: [{ id: 'zop_field', shape: [circle(-200_000, 0, 80_000)], adds: true }],
		};
		deriveMap({ ...held, zones: [zone] }, caches);
		const found = thingsAt(caches.places, -200_000, 0, { reachM: 0, stepM: 10_000 });
		expect(found.map(({ thing, entityId }) => [thing.type, entityId])).toEqual([
			['zone', 'e_field'],
			['polity', WEST.id],
			['landmass', undefined],
		]);
		expect(found[1]?.rings.length).toBeGreaterThan(0);
		// Out at sea no one holds anything.
		expect(holderAt(caches, ISLAND_M * 1.4, 0)).toEqual([]);
	});

	it('says where the name of a polity about to be founded would stand: where a derive then puts it', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		deriveMap(held, caches);
		const north: Polity = { id: 'e_north', classId: 'realm', color: 3 };
		const strokes = [hold(north.id, ...box(-FAR_M, -FAR_M, FAR_M, -250_000))];
		const standing = polityStanding(held, strokes, caches);
		expect(standing?.y).toBeLessThan(-250_000);
		const founded = deriveMap({
			...held,
			layers: { ...held.layers, political: [...halves, ...strokes] },
			polities: [EAST, north, WEST],
		});
		expect(founded.places[1]).toMatchObject({ id: north.id, ...standing });
		// Strokes that take in no land found nothing.
		const atSea = [hold(north.id, ...box(ISLAND_M * 1.5, 0, ISLAND_M * 1.7, 100_000))];
		expect(polityStanding(held, atSea, caches)).toBeUndefined();
	});

	it('folds no stroke again once a polity that was about to be founded is given up', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		deriveMap(held, caches);
		const { fold } = caches.territories.areas;
		const north = hold('e_north', ...box(-FAR_M, -FAR_M, FAR_M, -250_000));
		const farther = hold('e_north', ...box(-FAR_M, 250_000, FAR_M, FAR_M));
		// Asked of one stroke, then of two: each is folded once, on what was painted.
		expect(polityStanding(held, [north], caches)).toBeDefined();
		expect(polityStanding(held, [north, farther], caches)).toBeDefined();
		const folded = fold.replayed;
		// Given up: the world is as it was, and what was painted is still folded.
		deriveMap(held, caches);
		expect(fold.replayed).toBe(folded);
		// Founded after all: its strokes are folded already.
		deriveMap(
			{
				...held,
				layers: { ...held.layers, political: [...halves, north, farther] },
				polities: [EAST, { id: 'e_north', classId: 'realm', color: 3 }, WEST],
			},
			caches,
		);
		expect(fold.replayed).toBe(folded + 2);
	});

	it('works the territories out as a stage of its own, and not again while nothing they read changes', () => {
		const caches = createCaches();
		let now = 0;
		const clock = () => {
			now += 1;
			return now;
		};
		const { stats } = deriveMap(held, caches, clock);
		expect(stats.stageMs?.territories).toBeGreaterThan(0);
		const worked = { territories: caches.territories.worked, realms: caches.realms.worked };
		expect(worked.territories).toBe(1);
		expect(worked.realms).toBeGreaterThan(0);
		// The same world read again, a name, another style: nothing of who holds what is worked out.
		const again = structuredClone(held);
		for (const unchanged of [
			again,
			{ ...again, entities: [{ id: 'e_land', type: 'landmass' as const, x: 0, y: 0 }] },
			{ ...again, style: atlasStyle },
		]) {
			deriveMap(unchanged, caches);
		}
		expect(caches.territories.worked).toBe(worked.territories);
		expect(caches.realms.worked).toBe(worked.realms);
	});

	it('draws another style from the very same tiles, realms and all', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const ink = deriveMap(held, caches).scene;
		const atlas = deriveMap({ ...held, style: atlasStyle }, caches).scene;
		expect(atlas.items.every((item, index) => item === ink.items[index])).toBe(true);
		expect(atlas.terrain.realm.colors).toEqual(ink.terrain.realm.colors);
	});

	describe('whose border was painted along a river', () => {
		/** The longest river on the island as the engine infers it. */
		function mainRiver(caches: ReturnType<typeof createCaches>): Watercourse {
			const courses = caches.watercourses.last?.watershed.courses ?? [];
			const wetLength = (course: Watercourse) => {
				const wet = wetOf(course);
				return wet ? wet.to - wet.from : 0;
			};
			const [longest] = [...courses].sort((a, b) => wetLength(b) - wetLength(a));
			if (!longest) throw new Error('the island has a river');
			return longest;
		}

		/** The wet points of a course, in meters. */
		function waterOf(course: Watercourse): { x: number; y: number }[] {
			const wet = wetOf(course);
			if (!wet) return [];
			return Array.from({ length: wet.to - wet.from + 1 }, (_, i) => ({
				x: course.course[(wet.from + i) * 2] ?? 0,
				y: course.course[(wet.from + i) * 2 + 1] ?? 0,
			}));
		}

		/**
		 * Two polities painted either side of a line drawn loosely along a river: through every
		 * few of its points, each set a little off the water, and on past both its ends.
		 */
		function parted(course: Watercourse): AreaOp[] {
			const water = waterOf(course);
			const EVERY = 6;
			const OFF_M = 14_000;
			const line = water
				.filter((_, index) => index % EVERY === 0)
				.map(({ x, y }, index) => [x + (index % 2 === 0 ? OFF_M : -OFF_M), y] as const);
			const first = water[0] ?? { x: 0, y: 0 };
			const last = water[water.length - 1] ?? first;
			const length = Math.hypot(last.x - first.x, last.y - first.y);
			const along = { x: (last.x - first.x) / length, y: (last.y - first.y) / length };
			const before = [first.x - along.x * FAR_M, first.y - along.y * FAR_M] as const;
			const after = [last.x + along.x * FAR_M, last.y + along.y * FAR_M] as const;
			const mid = { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 };
			const left = [mid.x + along.y * FAR_M, mid.y - along.x * FAR_M] as const;
			const right = [mid.x - along.y * FAR_M, mid.y + along.x * FAR_M] as const;
			return [
				hold(WEST.id, before, ...line, after, left),
				hold(EAST.id, before, ...line, after, right),
			];
		}

		/** How many points beside a river's water each polity holds on each bank, where the line was painted near it. */
		function banks(
			caches: ReturnType<typeof createCaches>,
			course: Watercourse,
			painted: Watercourse,
		) {
			const BESIDE_M = 3_000;
			const NEAR_M = 20_000;
			const line = waterOf(painted);
			const water = waterOf(course);
			const counts = { split: 0, same: 0, unheld: 0 };
			for (let i = 1; i + 1 < water.length; i++) {
				const here = water[i];
				const next = water[i + 1];
				if (!here || !next) continue;
				// Only where the painted line still runs near this water does the border keep to it.
				const near = line.some((point) => Math.hypot(point.x - here.x, point.y - here.y) < NEAR_M);
				const fromSource = i * 2_000;
				if (!near || fromSource < 80_000) continue;
				const length = Math.hypot(next.x - here.x, next.y - here.y);
				if (length === 0) continue;
				const across = {
					x: (-(next.y - here.y) / length) * BESIDE_M,
					y: ((next.x - here.x) / length) * BESIDE_M,
				};
				const [one] = holderAt(caches, here.x + across.x, here.y + across.y);
				const [other] = holderAt(caches, here.x - across.x, here.y - across.y);
				if (one === undefined || other === undefined) counts.unheld += 1;
				else if (one === other) counts.same += 1;
				else counts.split += 1;
			}
			return counts;
		}

		it('runs along the river, and along it still once the land has moved it: no sliver is left', {
			timeout: SEVERAL_DERIVES_MS * 2,
		}, () => {
			const caches = createCaches();
			deriveMap(land, caches);
			const river = mainRiver(caches);
			const political = parted(river);
			const settled = { ...land, layers: { ...land.layers, political }, polities };
			deriveMap(settled, caches);
			const along = banks(caches, river, river);
			expect(along.split).toBeGreaterThan(40);
			expect(along.same + along.unheld).toBeLessThanOrEqual(along.split * 0.05);

			// Mountains raised beside the river push its water aside.
			const water = waterOf(river);
			const middle = water[Math.floor(water.length * 0.6)] ?? { x: 0, y: 0 };
			const range = areaOp(middle.x + 25_000, middle.y, 60_000, 'mountains');
			const raised = {
				...settled,
				layers: { ...settled.layers, relief: [range] },
			};
			const after = deriveMap(raised, caches);
			const moved = mainRiverNear(caches, river);
			expect(moved).not.toBe(river);
			const followed = banks(caches, moved, river);
			expect(followed.split).toBeGreaterThan(40);
			expect(followed.same + followed.unheld).toBeLessThanOrEqual(followed.split * 0.05);
			// Every part of the land is one polity's and no more: nothing was left between them.
			for (let y = -ISLAND_M; y <= ISLAND_M; y += 37_000) {
				for (let x = -ISLAND_M; x <= ISLAND_M; x += 41_000) {
					const landHere = thingsAt(caches.places, x, y, {
						reachM: 0,
						stepM: 10_000,
						only: 'landmass',
					});
					if (landHere.length > 0) expect(holderAt(caches, x, y)).toHaveLength(1);
				}
			}
			expect(after.scene).toEqual(deriveMap(raised).scene);
			// A border on the river is no line of its own: the edges that lie on its water do not run overland.
			const made = caches.territories.last?.territories;
			if (!made) throw new Error('the territories were worked out');
			const onWater = new Set(
				waterOf(moved).map(({ x, y }) => `${Math.round(x / 10)},${Math.round(y / 10)}`),
			);
			let carried = 0;
			for (let e = 0; e < made.overland.length; e++) {
				const ends = [0, 2].map(
					(at) =>
						`${Math.round((made.edges[e * 4 + at] ?? 0) / 10)},${Math.round((made.edges[e * 4 + at + 1] ?? 0) / 10)}`,
				);
				if (!ends.every((end) => onWater.has(end))) continue;
				carried += 1;
				expect(made.overland[e]).toBe(0);
			}
			expect(carried).toBeGreaterThan(80);
		});

		/** The course that now carries the water of a river that was: the one most of whose old points still lie near. */
		function mainRiverNear(caches: ReturnType<typeof createCaches>, was: Watercourse): Watercourse {
			const old = waterOf(was);
			const courses = caches.watercourses.last?.watershed.courses ?? [];
			let best: Watercourse | undefined;
			let most = -1;
			for (const course of courses) {
				const water = waterOf(course);
				if (water.length < 20) continue;
				let near = 0;
				for (let i = 0; i < old.length; i += 5) {
					const point = old[i];
					if (point && water.some((w) => Math.hypot(w.x - point.x, w.y - point.y) < 30_000))
						near += 1;
				}
				if (near > most) {
					most = near;
					best = course;
				}
			}
			if (!best) throw new Error('the island still has a river');
			return best;
		}
	});

	it('holds the fixture continent’s realms on tiles a fresh derive agrees with', {
		timeout: SEVERAL_DERIVES_MS * 2,
	}, () => {
		const { political, polities: three } = archipelagoRealms();
		const world = archipelagoWorld();
		const caches = createCaches();
		deriveMap(input(world), caches);
		const realms = { ...input({ ...world, political }), polities: three };
		const { scene, places } = deriveMap(realms, caches);
		expect(scene).toEqual(deriveMap(realms).scene);
		expect(places.filter(({ thing }) => thing?.type === 'polity')).toHaveLength(3);
		const colors = new Set(scene.items.flatMap(({ realms }) => [...(realms?.colors ?? [])]));
		expect(colors).toEqual(new Set([1, 2, 3]));
	});
});

describe('deriveMap with settlements', () => {
	const SEVERAL_DERIVES_MS = 60_000;
	const world = archipelagoWorld();
	const settled = archipelagoSettlements();
	const holdM = pointGenerator.holdMm * FIXTURE_METERS_PER_MM;

	it('stands the fixture’s settlements on what each was put on, marks them, and leaves the ground as it was', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const bare = deriveMap(input(world), caches);
		const { scene, places } = deriveMap({ ...input(world), points: settled }, caches);
		for (const feature of settled) {
			const place = places.find(({ id }) => id === feature.id);
			if (!place) throw new Error(`${feature.id} stands nowhere`);
			expect(place.thing).toEqual({ type: feature.kind, classId: feature.classId });
			expect(place.on, feature.id).toBe(feature.anchor);
			const carried = Math.hypot(place.x - feature.x, place.y - feature.y);
			// One that holds on to something was put a little off it, and is carried there.
			if (feature.anchor) {
				expect(carried, feature.id).toBeGreaterThan(0);
				expect(carried, feature.id).toBeLessThanOrEqual(holdM);
			} else expect(carried).toBe(0);
		}
		expect(scene.marks?.map(({ id, provenance }) => [id, provenance])).toEqual(
			settled.map(({ id }) => [`point/${id}`, [id]]),
		);
		for (const mark of scene.marks ?? []) {
			const place = places.find(({ id }) => id === mark.provenance[0]);
			expect(mark).toMatchObject({ x: place?.x, y: place?.y });
			expect(mark.shapes.length).toBeGreaterThan(0);
		}
		// Nothing of the surface reads them: every tile is the very object it was.
		expect(scene.items).toHaveLength(bare.scene.items.length);
		scene.items.forEach((item, k) => {
			expect(item).toBe(bare.scene.items[k]);
		});
		expect(scene.sea).toBe(bare.scene.sea);
		expect(scene.climate).toBe(bare.scene.climate);
		expect(bare.scene.marks).toBeUndefined();
	});

	it('gives the same marks from what it kept as from nothing, after the land they stand on has moved', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		deriveMap({ ...input(world), points: settled }, caches);
		// More land by the capital's shore, and high ground across the city's river.
		const moved = {
			...world,
			surface: [
				...world.surface,
				{ ...op(circle(-470_000, 60_000, 60_000)), value: 'land' as const },
			],
			relief: [...world.relief, areaOp(-838_000, -180_000, 70_000, 'mountains')],
		};
		const kept = deriveMap({ ...input(moved), points: settled }, caches);
		const fresh = deriveMap({ ...input(moved), points: settled });
		expect(kept.scene.marks).toEqual(fresh.scene.marks);
		expect(kept.places).toEqual(fresh.places);
	});
});
