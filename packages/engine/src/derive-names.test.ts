import { fantasyPack, inkStyle } from '@map/packs';
import { testFaces } from '@map/text/testing';
import { describe, expect, it } from 'vitest';
import type { AreaOp } from './areas';
import { createCaches, type DeriveInput, deriveMap } from './derive';
import {
	archipelagoAreaNames,
	archipelagoAreas,
	archipelagoLineNames,
	archipelagoNamedRoad,
	archipelagoNames,
	archipelagoRealms,
	archipelagoRivers,
	archipelagoRoutes,
	archipelagoSettlements,
	archipelagoWorld,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
	scatteredNames,
} from './fixtures';
import { MM_PER_PT } from './label-room';
import { type EntitySeed, PLACES, type Placement, thingsAt } from './places';
import { strokeShape } from './stroke';
import { areaOp, input } from './test-derive';
import { circle, op } from './test-fixtures';
import { inkBoxes } from './test-labels';

function raise(message: string): never {
	throw new Error(message);
}

describe('deriveMap with names', () => {
	const ISLAND_M = 600_000;
	const FOREST_M = 90_000;
	const island = op(circle(0, 0, ISLAND_M));
	const forest = (cx: number) => areaOp(cx, 0, FOREST_M, 'forest');
	const GREYWOOD: EntitySeed = { id: 'e_greywood', type: 'cover-area', x: -250_000, y: 0 };
	const EASTWOOD: EntitySeed = { id: 'e_eastwood', type: 'cover-area', x: 50_000, y: 0 };
	const LAND: EntitySeed = { id: 'e_land', type: 'landmass', x: 0, y: 300_000 };
	const entities = [GREYWOOD, EASTWOOD, LAND];
	const apart = input({ surface: [island], cover: [forest(GREYWOOD.x), forest(EASTWOOD.x)] });
	const FOREST_THING = { type: 'cover-area', classId: 'forest' };
	/** Derives of a small island, several to a test. */
	const SEVERAL_DERIVES_MS = 30_000;

	// Until Details could change a place's class, the caches never met a place that had changed.
	it('draws a place that becomes another class from kept caches as a fresh derive would', {
		timeout: SEVERAL_DERIVES_MS,
	}, async () => {
		const faces = await testFaces();
		const caches = createCaches();
		const classes = fantasyPack.points.classes;
		const names = ['Caldmoor', 'Ashbury', 'Holt', 'Wick', 'Fenby', 'Morrow'];
		const ofClass = (index: number) => {
			const { id: classId, kind } = classes[index % classes.length] ?? raise('no classes');
			return { classId, kind };
		};
		// Close enough together that a larger name takes room from the names round it.
		let points = names.map((name, k) => ({
			id: name,
			...ofClass(k),
			x: ((k % 3) - 1) * 60_000,
			y: Math.floor(k / 3) * 30_000,
		}));
		const base = {
			...input({ surface: [island] }),
			faces,
			names: Object.fromEntries(names.map((name) => [name, name])),
		};
		deriveMap({ ...base, points }, caches);
		for (let changed = 0; changed < names.length; changed++) {
			points = points.map((point, k) => (k === changed ? { ...point, ...ofClass(k + 1) } : point));
			const kept = deriveMap({ ...base, points }, caches);
			const fresh = deriveMap({ ...base, points });
			expect(kept.scene.labels).toEqual(fresh.scene.labels);
			expect(kept.scene.marks).toEqual(fresh.scene.marks);
			expect(kept.places).toEqual(fresh.places);
			expect(kept.crowdedOut).toEqual(fresh.crowdedOut);
		}
	});

	it('says where each name stands, in the order the names were given', () => {
		const standing = ({ id, x, y }: EntitySeed, thing: unknown) => ({ id, x, y, thing });
		expect(deriveMap({ ...apart, entities }).places).toMatchObject([
			standing(GREYWOOD, FOREST_THING),
			standing(EASTWOOD, FOREST_THING),
			standing(LAND, { type: 'landmass' }),
		]);
		expect(deriveMap(apart).places).toEqual([]);
	});

	it('keeps a forest’s name when another forest is painted into it', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const before = deriveMap({ ...apart, entities }, caches).places;
		const between = forest((GREYWOOD.x + EASTWOOD.x) / 2);
		const merged = {
			...apart,
			layers: { ...apart.layers, cover: [...apart.layers.cover, between] },
		};
		const after = deriveMap({ ...merged, entities }, caches);
		const stood = ({ id, x, y, thing }: Placement) => ({ id, x, y, thing });
		expect(after.places.map(stood)).toEqual(before.map(stood));
		expect(after.places).toEqual(deriveMap({ ...merged, entities }).places);
		// One forest now: both names are its, each nearer its own end.
		const at = (x: number) =>
			thingsAt(caches.places, x, 0, { reachM: 0, stepM: FOREST_M, only: 'cover-area' })[0];
		expect(at(GREYWOOD.x)?.entityId).toBe(GREYWOOD.id);
		expect(at(EASTWOOD.x)?.entityId).toBe(EASTWOOD.id);
		expect(at(between.shape[0]?.[0] ?? 0)?.rings).toHaveLength(1);
	});

	it('leaves a name unplaced when its forest is cleared, and places it again when the forest is back', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		deriveMap({ ...apart, entities }, caches);
		const clearing = areaOp(GREYWOOD.x, 0, FOREST_M * 2, null);
		const cleared = {
			...apart,
			layers: { ...apart.layers, cover: [...apart.layers.cover, clearing] },
		};
		const [greywood, eastwood] = deriveMap({ ...cleared, entities }, caches).places;
		// The other forest is farther off than a name reaches for its kind.
		expect(EASTWOOD.x - FOREST_M - GREYWOOD.x).toBeGreaterThan(
			PLACES.nearMm * FIXTURE_METERS_PER_MM,
		);
		expect(greywood).toEqual({ id: GREYWOOD.id, x: GREYWOOD.x, y: GREYWOOD.y });
		expect(eastwood?.thing).toEqual(FOREST_THING);
		expect(deriveMap({ ...apart, entities }, caches).places).toEqual(
			deriveMap({ ...apart, entities }).places,
		);
	});

	it('holds a river’s name through edits, as a fresh derive would', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const land = input({ surface: [island] });
		deriveMap(land, caches);
		const [course] = caches.watercourses.last?.watershed.courses ?? [];
		if (!course) throw new Error('the island has a river');
		const mid = Math.floor(course.halves.length * 0.75) * 2;
		const river: EntitySeed = {
			id: 'e_river',
			type: 'watercourse',
			x: Math.round((course.course[mid] ?? 0) / FIXTURE_FRAME.quantumM) * FIXTURE_FRAME.quantumM,
			y:
				Math.round((course.course[mid + 1] ?? 0) / FIXTURE_FRAME.quantumM) * FIXTURE_FRAME.quantumM,
		};
		const named = { ...land, entities: [river] };
		expect(deriveMap(named, caches).places[0]?.thing).toEqual({ type: 'watercourse' });
		// A forest elsewhere changes no river: the name stands where it stood.
		const wooded = { ...named, layers: { ...named.layers, cover: [forest(GREYWOOD.x)] } };
		expect(deriveMap(wooded, caches).places).toEqual(deriveMap(named).places);
		// Mountains over its course move the water; wherever the name ends up, a fresh derive agrees.
		const range = areaOp(river.x, river.y, FOREST_M * 2, 'mountains');
		const raised = { ...named, layers: { ...named.layers, relief: [range] } };
		expect(deriveMap(raised, caches).places).toEqual(deriveMap(raised).places);
		// With no rain there is no river left to name.
		const dry = { ...named, settings: { 'weather.rain': 0 } };
		expect(deriveMap(dry, caches).places).toEqual([{ id: river.id, x: river.x, y: river.y }]);
	});

	it('looks up names as a stage of its own, and none again while nothing they read changes', () => {
		const caches = createCaches();
		let now = 0;
		const clock = () => {
			now += 1;
			return now;
		};
		const named = { ...apart, entities: scatteredNames(25) };
		const { stats } = deriveMap(named, caches, clock);
		expect(stats.stageMs?.places).toBeGreaterThan(0);
		const looked = caches.places.looked;
		expect(looked).toBe(named.entities.length);
		deriveMap(named, caches);
		expect(caches.places.looked).toBe(looked);
	});
});

describe('deriveMap with names set on the map', () => {
	const SEVERAL_DERIVES_MS = 60_000;
	const world = archipelagoWorld();
	const settled = archipelagoSettlements();
	const names = archipelagoNames();

	it('sets each settlement’s name beside its mark, and nothing of the terrain reads it', {
		timeout: SEVERAL_DERIVES_MS,
	}, async () => {
		const faces = await testFaces();
		const caches = createCaches();
		const unnamed = deriveMap({ ...input(world), points: settled }, caches);
		const { scene } = deriveMap({ ...input(world), points: settled, names, faces }, caches);
		expect(scene.labels?.map(({ text }) => text).sort()).toEqual(Object.values(names).sort());
		for (const label of scene.labels ?? []) {
			const mark = scene.marks?.find(({ provenance }) => provenance[0] === label.provenance[0]);
			expect(label).toMatchObject({ x: mark?.x, y: mark?.y, heightM: mark?.heightM });
		}
		scene.items.forEach((item, k) => {
			expect(item).toBe(unnamed.scene.items[k]);
		});
		expect(scene.marks).toEqual(unnamed.scene.marks);
		expect(unnamed.scene.labels).toBeUndefined();
	});

	/** A forest painted with one stroke of the brush between two points, as the editor paints it. */
	function forestStroke(
		id: string,
		from: { x: number; y: number },
		to: { x: number; y: number },
		widthM: number,
	): AreaOp {
		const STEPS = 12;
		const samples = Array.from({ length: STEPS + 1 }, (_, k) => ({
			x: from.x + ((to.x - from.x) * k) / STEPS,
			y: from.y + ((to.y - from.y) * k) / STEPS,
			pressure: 0.5,
		}));
		return {
			id,
			value: 'forest',
			shape: strokeShape(samples, {
				diameterM: widthM,
				pressureSensitive: false,
				closeDistanceM: widthM,
			}),
			// Three tenths of the brush's width, as the editor gives a stroke.
			corridorM: widthM * 0.3,
			roughness: 1,
		};
	}

	// Regression: a name was laid out inside its area's natural edge, whose bays pinch the room
	// a line through the area has: a forest 20 mm long and 8 across lost the name it held as
	// painted.
	it('sets a forest’s name across it as it was painted: a rough edge takes no name away', {
		timeout: SEVERAL_DERIVES_MS,
	}, async () => {
		const faces = await testFaces();
		const FROM = { x: -300_000, y: 520_000 };
		const TO = { x: -180_000, y: 520_000 };
		const forest = forestStroke('elderwood', FROM, TO, 80_000);
		const seed: EntitySeed = {
			id: 'e_elder',
			type: 'cover-area',
			x: (FROM.x + TO.x) / 2,
			y: FROM.y,
		};
		const { scene } = deriveMap({
			...input({ ...world, cover: [...world.cover, forest] }),
			entities: [seed],
			names: { e_elder: 'Elderwood' },
			faces,
		});
		expect(scene.labels?.map(({ text }) => text)).toEqual(['ELDERWOOD']);
	});

	it('sets a small forest’s name and a short trail’s smaller, running the forest’s on past its ends', {
		timeout: SEVERAL_DERIVES_MS,
	}, async () => {
		const faces = await testFaces();
		// As the owner's pick was rendered: a forest painted 20 km long with a brush 40 km wide,
		// and a trail of 10 mm between two villages.
		const FROM = { x: -1_010_000, y: 520_000 };
		const TO = { x: -990_000, y: 520_000 };
		const WIDTH_M = 40_000;
		const oak = forestStroke('oak', FROM, TO, WIDTH_M);
		const villages = [
			{ id: 'v_pell', kind: 'settlement' as const, classId: 'village', x: 500_000, y: 85_000 },
			{ id: 'v_roke', kind: 'settlement' as const, classId: 'village', x: 600_000, y: 92_000 },
		];
		const { scene } = deriveMap({
			...input({ ...world, cover: [...world.cover, oak] }),
			points: villages,
			routes: [
				{
					id: 'r_ridge',
					classId: 'trail',
					path: Float64Array.from([500_000, 85_000, 600_000, 92_000]),
					corridorM: 30_000,
					from: { point: 'v_pell' },
					to: { point: 'v_roke' },
					entityId: 'n_ridge',
				},
			],
			entities: [{ id: 'e_oak', type: 'cover-area', x: (FROM.x + TO.x) / 2, y: FROM.y }],
			names: { e_oak: 'Oak Holt', v_pell: 'Pell', v_roke: 'Roke', n_ridge: 'Ridge Way' },
			faces,
		});
		const sizePt = (text: string) => {
			const label = scene.labels?.find((each) => each.text === text);
			return label ? label.emM / MM_PER_PT / FIXTURE_METERS_PER_MM : 0;
		};
		const { forest } = inkStyle.labels.areas;
		const { trail } = inkStyle.labels.lines;
		expect(sizePt('OAK HOLT')).toBeLessThan(forest?.sizePt.least ?? 0);
		expect(sizePt('OAK HOLT')).toBeGreaterThanOrEqual(forest?.smallest?.sizePt ?? 0);
		expect(sizePt('Ridge Way')).toBeLessThan(trail?.sizePt ?? 0);
		expect(sizePt('Ridge Way')).toBeGreaterThanOrEqual(trail?.smallestPt ?? 0);
		const oakLabel = scene.labels?.find(({ text }) => text === 'OAK HOLT');
		const boxes = oakLabel ? inkBoxes(oakLabel, faces, scene.terrain.liftPerM) : [];
		const spanM =
			Math.max(...boxes.map(({ maxX }) => maxX)) - Math.min(...boxes.map(({ minX }) => minX));
		expect(spanM).toBeGreaterThan(TO.x - FROM.x + WIDTH_M);
	});

	// Regression: a realm's name, set before every name beside a mark, took all eight places of a
	// village's name by Vellard, which was then not set.
	it('leaves a village beside a realm’s name a place for its own, kept as fresh', {
		timeout: SEVERAL_DERIVES_MS,
	}, async () => {
		const faces = await testFaces();
		const { political, polities } = archipelagoRealms();
		const named = {
			...input({ ...world, political }),
			polities,
			points: settled,
			routes: [...archipelagoRoutes(), archipelagoNamedRoad()],
			entities: [...archipelagoRivers(), ...archipelagoAreas()],
			names: { ...names, ...archipelagoLineNames(), ...archipelagoAreaNames() },
			faces,
		};
		const withVillage = {
			...named,
			points: [
				...settled,
				{
					id: 'v_holt',
					kind: 'settlement' as const,
					classId: 'village',
					x: -1_451_000,
					y: -41_000,
				},
			],
			names: { ...named.names, v_holt: 'Holt' },
		};
		const caches = createCaches();
		deriveMap(named, caches);
		const kept = deriveMap(withVillage, caches).scene.labels ?? [];
		expect(kept.some(({ provenance }) => provenance[0] === 'v_holt')).toBe(true);
		expect(kept).toEqual(deriveMap(withVillage).scene.labels);
	});

	it('sets the same names from what it kept as from nothing, after a rename, a move and a new road', {
		timeout: SEVERAL_DERIVES_MS,
	}, async () => {
		const faces = await testFaces();
		const caches = createCaches();
		const named = { ...input(world), points: settled, routes: archipelagoRoutes(), faces };
		deriveMap({ ...named, names }, caches);
		const [capital, , town] = settled;
		if (!capital || !town) throw new Error('the fixture puts a capital and a town');
		const steps: DeriveInput[] = [
			{ ...named, names: { ...names, [town.id]: 'Holt under Edge' } },
			{
				...named,
				names,
				points: settled.map((point) =>
					point.id === town.id ? { ...point, x: point.x + 40_000, y: point.y - 30_000 } : point,
				),
			},
			{
				...named,
				names,
				routes: [
					...archipelagoRoutes(),
					{
						id: 'r_new',
						classId: 'road',
						path: Float64Array.from([capital.x, capital.y, capital.x + 300_000, capital.y]),
						corridorM: 60_000,
						from: { point: capital.id },
					},
				],
			},
		];
		for (const step of steps) {
			const kept = deriveMap(step, caches);
			const fresh = deriveMap(step);
			expect(kept.scene.labels).toEqual(fresh.scene.labels);
		}
	});
});
