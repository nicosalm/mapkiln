import { atlasStyle, fantasyPack, inkStyle, pointGenerator, terrainGenerator } from '@map/packs';
import { type Bounds, GLYPH_STRIDE, type LabelItem } from '@map/scene';
import { type FaceId, type FaceSet, faceIdOf } from '@map/text';
import { testFaces } from '@map/text/testing';
import { describe, expect, it } from 'vitest';
import { areaClassOf } from './area-labels';
import type { AreaOp } from './areas';
import { wetOf } from './course-water';
import { createCaches, type DeriveInput, deriveMap, polityStanding } from './derive';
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
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
	scatteredNames,
} from './fixtures';
import { MM_PER_PT } from './label-room';
import { type EntitySeed, PLACES, thingsAt, zonesShown } from './places';
import { strokeShape } from './stroke';
import type { Watercourse } from './terrain/watercourses';
import type { Polity } from './territories';
import { circle, op } from './test-fixtures';
import type { Zone } from './zones';

const view = { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM };
const base = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack };
const STROKE_RADIUS_M = 200_000;
const CANDIDATE_CORRIDOR_M = 60_000;

function input(layers: Partial<DeriveInput['layers']>): DeriveInput {
	return { ...base, layers: { surface: [], relief: [], cover: [], political: [], ...layers } };
}

/** The page's box round each inked glyph of a label, its halo included, turned the way it runs. */
function inkBoxes(label: LabelItem, faces: FaceSet, liftPerM: number): Bounds[] {
	const face = faces.get(label.face as FaceId);
	if (!face) return [];
	const scale = label.emM / face.unitsPerEm;
	const halo = label.halo?.widthM ?? 0;
	const anchorY = label.y - label.heightM * liftPerM;
	const boxes: Bounds[] = [];
	for (let at = 0; at < label.glyphs.length; at += GLYPH_STRIDE) {
		const ink = face.box(label.glyphs[at] ?? 0);
		if (ink.maxX <= ink.minX) continue;
		const ox = label.x + (label.glyphs[at + 1] ?? 0);
		const oy = anchorY + (label.glyphs[at + 2] ?? 0);
		const ux = label.glyphs[at + 3] ?? 1;
		const uy = label.glyphs[at + 4] ?? 0;
		const corners = [
			[ink.minX * scale - halo, -ink.maxY * scale - halo],
			[ink.maxX * scale + halo, -ink.maxY * scale - halo],
			[ink.maxX * scale + halo, -ink.minY * scale + halo],
			[ink.minX * scale - halo, -ink.minY * scale + halo],
		].map(([along = 0, down = 0]) => [ox + along * ux - down * uy, oy + along * uy + down * ux]);
		const xs = corners.map(([x = 0]) => x);
		const ys = corners.map(([, y = 0]) => y);
		boxes.push({
			minX: Math.min(...xs),
			minY: Math.min(...ys),
			maxX: Math.max(...xs),
			maxY: Math.max(...ys),
		});
	}
	return boxes;
}

function areaOp(cx: number, cy: number, radius: number, value: string | null): AreaOp {
	return { ...op(circle(cx, cy, radius)), value, corridorM: CANDIDATE_CORRIDOR_M };
}

describe('deriveMap with relief and cover', () => {
	const world = archipelagoWorld();
	const { scene } = deriveMap(input(world));

	it('raises relief and shows trees and low ground in the surface', () => {
		expect(scene.items.length).toBeGreaterThan(0);
		expect(scene.items.some((item) => item.maxHeightM > 1_000)).toBe(true);
		expect(scene.items.some((item) => item.canopy?.some((density) => density > 0.9))).toBe(true);
		expect(scene.items.some((item) => item.flat?.some((tone) => tone > 0.9))).toBe(true);
	});

	it('carries the water near land in the surface, and nothing of the open sea', () => {
		const offshoreCells = terrainGenerator.offshoreMm / terrainGenerator.cellMm;
		const allWater = scene.items.filter((item) => item.maxHeightM === 0);
		expect(allWater.length).toBeGreaterThan(0);
		for (const item of scene.items) {
			// Every tile holds land or water within reach of it.
			expect(item.inland.some((cells) => cells > -offshoreCells)).toBe(true);
		}
	});

	it('records which strokes the surface came from', () => {
		const provenance = new Set(scene.items.flatMap((item) => item.provenance));
		for (const op of [...world.surface, ...world.relief, ...world.cover]) {
			if (op.value !== null && op.value !== 'water') expect(provenance.has(op.id)).toBe(true);
		}
	});

	/** Four full derives of the fixture world. */
	const SEVERAL_DERIVES_MS = 30_000;

	it('matches a fresh derive after edits, reusing tiles', { timeout: SEVERAL_DERIVES_MS }, () => {
		const caches = createCaches();
		const before = deriveMap(input(world), caches).scene.items;
		const edited = {
			...world,
			cover: [...world.cover, areaOp(300_000, 500_000, 120_000, 'forest')],
		};
		const after = deriveMap(input(edited), caches).scene;
		expect(after).toEqual(deriveMap(input(edited)).scene);
		// Renderers keep what they drew for an item that is the very same object.
		const kept = after.items.filter((item) => before.includes(item));
		expect(kept.length).toBeGreaterThan(after.items.length * 0.9);
		expect(kept.length).toBeLessThan(after.items.length);
		expect(deriveMap(input(world), caches).scene).toEqual(deriveMap(input(world)).scene);
	});

	it('leaves tiles far from a new stroke exactly as they were', () => {
		const caches = createCaches();
		const before = deriveMap(input(world), caches).scene.items;
		const islet = op(circle(3_300_000, 1_500_000, 60_000));
		const after = deriveMap(input({ ...world, surface: [...world.surface, islet] }), caches).scene
			.items;
		const kept = after.filter((item) => before.includes(item));
		expect(kept.length).toBeGreaterThan(before.length * 0.9);
		expect(after.length).toBeGreaterThan(before.length);
	});

	// Regression: a tile's key took in the ids of every stroke within reach of it, so a stroke
	// that changed nothing was redrawn, sent and uploaded all the same.
	it('redraws nothing for a stroke that changes nothing, and still names it as a source', () => {
		const caches = createCaches();
		const before = deriveMap(input(world), caches).scene.items;
		// Forest over ground that is forest already.
		const again = areaOp(-700_000, 300_000, 30_000, 'forest');
		const after = deriveMap(input({ ...world, cover: [...world.cover, again] }), caches).scene
			.items;
		expect(after.map((item) => item.key)).toEqual(before.map((item) => item.key));
		after.forEach((item, index) => {
			expect(item.heights).toBe(before[index]?.heights);
		});
		expect(after.some((item) => item.provenance.includes(again.id))).toBe(true);
	});

	// Regression: a stroke on any layer ran the whole coast again.
	it('leaves the coast alone when a stroke paints another layer', () => {
		const caches = createCaches();
		deriveMap(input(world), caches);
		const coast = caches.land;
		const computed = caches.coast.computed;
		deriveMap(input({ ...world, cover: [...world.cover, areaOp(0, 0, 50_000, 'forest')] }), caches);
		expect(caches.land).toBe(coast);
		expect(caches.coast.computed).toBe(computed);
	});

	it('draws nothing for classes the style does not know', () => {
		const unknown = { ...world, cover: [areaOp(-600_000, 0, STROKE_RADIUS_M, 'lava-field')] };
		const items = deriveMap(input(unknown)).scene.items;
		expect(items.some((item) => item.canopy)).toBe(false);
	});

	it('says how wet and how warm it is over the whole world, and nothing where there is no land', () => {
		const climate = scene.climate;
		if (!climate || !scene.sea) throw new Error('land has a climate and a sea');
		expect(climate.wetness.some((wet) => wet > 0)).toBe(true);
		expect(climate.warmth.every((warmth) => warmth >= 0 && warmth <= 1)).toBe(true);
		expect(climate.cellM).toBe(scene.sea.cellM);
		// It covers the world, and the sea floor's grid where that reaches past it.
		const west = Math.min(scene.sea.originI * scene.sea.cellM, FIXTURE_EXTENT.minX);
		const north = Math.min(scene.sea.originJ * scene.sea.cellM, FIXTURE_EXTENT.minY);
		expect(climate.originI * climate.cellM).toBeLessThanOrEqual(west);
		expect(climate.originJ * climate.cellM).toBeLessThanOrEqual(north);
		expect((climate.originI + climate.width) * climate.cellM).toBeGreaterThanOrEqual(
			FIXTURE_EXTENT.maxX,
		);
		expect((climate.originJ + climate.height) * climate.cellM).toBeGreaterThanOrEqual(
			FIXTURE_EXTENT.maxY,
		);
		expect(deriveMap(input({})).scene.climate).toBeUndefined();
	});

	it('changes how wet the land is with the weather, and leaves the ground as it was', () => {
		const caches = createCaches();
		const before = deriveMap(input(world), caches).scene;
		const windy = deriveMap(
			{ ...input(world), settings: { 'weather.rainShadow': 2 } },
			caches,
		).scene;
		expect(windy.climate?.key).not.toBe(before.climate?.key);
		expect(windy.sea).toBe(before.sea);
	});

	it('gives the very list of tiles it gave while nothing the surface shows has changed', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const caches = createCaches();
		const first = deriveMap(input(world), caches).scene.items;
		// The same strokes read again from the document, a name, a zone, another style.
		const same: DeriveInput[] = [
			input(structuredClone(world)),
			{ ...input(world), entities: [{ id: 'e_land', type: 'landmass', x: 0, y: 0 }] },
			{
				...input(world),
				zones: [
					{
						id: 'e_field',
						classId: 'area',
						ops: [{ id: 'zop_1', shape: [circle(0, 0, STROKE_RADIUS_M)], adds: true }],
					},
				],
			},
			{ ...input(world), style: atlasStyle },
		];
		for (const unchanged of same) expect(deriveMap(unchanged, caches).scene.items).toBe(first);
		// A stroke that shows nowhere is still named by the tiles near it: the list is made anew,
		// and is what a fresh derive makes.
		const [forest] = world.cover;
		if (!forest) throw new Error('the fixture paints cover');
		const again = { ...world, cover: [...world.cover, { ...forest, id: 'op_again' }] };
		const renamed = deriveMap(input(again), caches).scene.items;
		expect(renamed).not.toBe(first);
		expect(renamed).toEqual(deriveMap(input(again)).scene.items);
		expect(deriveMap(input(world), caches).scene.items).toEqual(first);
	});

	it('draws another style from the very same tiles: only the look changes', () => {
		const caches = createCaches();
		const ink = deriveMap(input(world), caches).scene;
		const atlas = deriveMap({ ...input(world), style: atlasStyle }, caches).scene;
		expect(atlas.items).toEqual(ink.items);
		expect(atlas.items.every((item, index) => item === ink.items[index])).toBe(true);
		expect(atlas.climate).toBe(ink.climate);
		expect(atlas.terrain).not.toEqual(ink.terrain);
	});
});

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

	it('says where each name stands, in the order the names were given', () => {
		const standing = ({ id, x, y }: EntitySeed, thing: unknown) => ({ id, x, y, thing });
		expect(deriveMap({ ...apart, entities }).places).toEqual([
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
		expect(after.places).toEqual(before);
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

	const RIVERS = archipelagoRivers();
	const lineNames = archipelagoLineNames();
	const namedRoutes = () => [...archipelagoRoutes(), archipelagoNamedRoad()];

	it('sets each river’s name along its course and a named road’s along its way, clear of the names beside marks', {
		timeout: SEVERAL_DERIVES_MS,
	}, async () => {
		const faces = await testFaces();
		const { scene } = deriveMap({
			...input(world),
			points: settled,
			routes: namedRoutes(),
			entities: RIVERS,
			names: { ...names, ...lineNames },
			faces,
		});
		const labels = scene.labels ?? [];
		const byId = (id: string) => labels.find(({ provenance }) => provenance[0] === id);
		const rivers = inkStyle.labels.lines.watercourse;
		const roads = inkStyle.labels.lines.road;
		for (const id of ['n_esk', 'n_tarrow']) {
			expect(byId(id)).toMatchObject({
				face: faceIdOf('sans', rivers?.face ?? 'regular'),
				color: rivers?.color,
				text: lineNames[id],
			});
		}
		expect(byId('e_long')).toMatchObject({
			face: faceIdOf('sans', roads?.face ?? 'regular'),
			color: roads?.color,
			text: 'The Long Road',
		});
		// Names beside marks come first, and no name along a line stands within their spacing.
		const spacing = inkStyle.labels.spacingMm * view.metersPerMm;
		const onPage = ({ x, y, heightM, bounds }: (typeof labels)[number]) => {
			const drawnY = y - heightM * scene.terrain.liftPerM;
			return {
				minX: x + bounds.minX,
				minY: drawnY + bounds.minY,
				maxX: x + bounds.maxX,
				maxY: drawnY + bounds.maxY,
			};
		};
		const beside = labels.filter(({ provenance }) => names[provenance[0] ?? ''] !== undefined);
		const along = labels.filter(({ provenance }) => names[provenance[0] ?? ''] === undefined);
		expect(along.length).toBeGreaterThanOrEqual(3);
		const apart = (a: Bounds, b: Bounds) =>
			a.maxX + spacing <= b.minX ||
			b.maxX + spacing <= a.minX ||
			a.maxY + spacing <= b.minY ||
			b.maxY + spacing <= a.minY;
		for (const line of along) {
			// A name along a line keeps each of its glyphs clear, its box round them all may not be.
			for (const glyph of inkBoxes(line, faces, scene.terrain.liftPerM)) {
				for (const point of beside) expect(apart(glyph, onPage(point))).toBe(true);
			}
		}
	});

	it('sets every name in the world’s typeface, and the same from what it kept as from nothing as the typeface changes', {
		timeout: SEVERAL_DERIVES_MS,
	}, async () => {
		const faces = await testFaces();
		const caches = createCaches();
		const named = {
			...input(world),
			points: settled,
			routes: namedRoutes(),
			entities: RIVERS,
			names: { ...names, ...lineNames },
			faces,
		};
		const sans = deriveMap(named, caches).scene.labels ?? [];
		expect(sans.every(({ face }) => face.startsWith('kiln-sans-'))).toBe(true);
		for (const typeface of ['serif', 'hand', 'sans'] as const) {
			const kept = deriveMap({ ...named, typeface }, caches).scene.labels ?? [];
			expect(kept).toEqual(deriveMap({ ...named, typeface }).scene.labels);
			expect(kept.length).toBeGreaterThan(0);
			expect(kept.every(({ face }) => face.startsWith(`kiln-${typeface}-`))).toBe(true);
		}
		// Every style of the hand-lettered face is the one face: a capital's name and a river's
		// are set in it alike, told apart by size and color.
		const hand = deriveMap({ ...named, typeface: 'hand' }).scene.labels ?? [];
		expect(new Set(hand.map(({ face }) => faces.get(face as FaceId))).size).toBe(1);
	});

	const AREAS = archipelagoAreas();
	const areaNames = archipelagoAreaNames();

	it('sets the largest areas’ names first, then the names beside marks and along lines, then the rest, none over another', {
		timeout: SEVERAL_DERIVES_MS,
	}, async () => {
		const faces = await testFaces();
		const { political, polities } = archipelagoRealms();
		const { scene, places } = deriveMap({
			...input({ ...world, political }),
			polities,
			points: settled,
			routes: namedRoutes(),
			entities: [...RIVERS, ...AREAS],
			names: { ...names, ...lineNames, ...areaNames },
			faces,
		});
		const labels = scene.labels ?? [];
		const byId = (id: string) => labels.find(({ provenance }) => provenance[0] === id);
		for (const id of Object.keys(areaNames)) {
			const label = byId(id);
			expect(label, id).toBeDefined();
			const rule = inkStyle.labels.areas;
			const thing = places.find((place) => place.id === id)?.thing;
			const classId = thing && areaClassOf(thing);
			const text = areaNames[id] ?? '';
			expect(label?.text).toBe(classId && rule[classId]?.capitals ? text.toUpperCase() : text);
		}
		// A realm's and a sea's names lead: they read nothing but the marks, so the names set
		// after them leave them as they would stand alone.
		const leading = (scene: typeof labels) =>
			scene.filter(({ provenance }) => {
				const thing = places.find(({ id }) => id === provenance[0])?.thing;
				const classId = thing && areaClassOf(thing);
				return classId !== undefined && inkStyle.labels.areas[classId]?.leads === true;
			});
		const alone = deriveMap({
			...input({ ...world, political }),
			polities,
			points: settled,
			routes: namedRoutes(),
			entities: AREAS,
			names: areaNames,
			faces,
		});
		expect(leading(labels).length).toBeGreaterThan(0);
		expect(leading(labels)).toEqual(leading(alone.scene.labels ?? []));
		// No glyph of a name across an area meets a glyph of any other name.
		const liftPerM = scene.terrain.liftPerM;
		const glyphBoxes = (label: LabelItem) => {
			const face = faces.get(label.face as FaceId);
			if (!face) throw new Error('no face');
			const scale = label.emM / face.unitsPerEm;
			const boxes: Bounds[] = [];
			for (let at = 0; at < label.glyphs.length; at += GLYPH_STRIDE) {
				const ink = face.box(label.glyphs[at] ?? 0);
				if (ink.maxX <= ink.minX) continue;
				const ox = label.x + (label.glyphs[at + 1] ?? 0);
				const oy = label.y - label.heightM * liftPerM + (label.glyphs[at + 2] ?? 0);
				const ux = label.glyphs[at + 3] ?? 1;
				const uy = label.glyphs[at + 4] ?? 0;
				const corners = [
					[ink.minX, ink.minY],
					[ink.maxX, ink.minY],
					[ink.maxX, ink.maxY],
					[ink.minX, ink.maxY],
				].map(([along = 0, up = 0]) => ({
					x: ox + along * scale * ux + up * scale * uy,
					y: oy + along * scale * uy - up * scale * ux,
				}));
				boxes.push({
					minX: Math.min(...corners.map(({ x }) => x)),
					minY: Math.min(...corners.map(({ y }) => y)),
					maxX: Math.max(...corners.map(({ x }) => x)),
					maxY: Math.max(...corners.map(({ y }) => y)),
				});
			}
			return boxes;
		};
		const across = labels.filter(({ provenance }) => areaNames[provenance[0] ?? ''] !== undefined);
		for (const label of across) {
			for (const other of labels) {
				if (other === label) continue;
				for (const a of glyphBoxes(label)) {
					for (const b of glyphBoxes(other)) {
						const meet = a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
						expect(meet, `${label.text} meets ${other.text}`).toBe(false);
					}
				}
			}
		}
	});

	it('sets the same names across areas from what it kept as from nothing, as land, names and realms change', {
		timeout: SEVERAL_DERIVES_MS,
	}, async () => {
		const faces = await testFaces();
		const caches = createCaches();
		const { political, polities } = archipelagoRealms();
		const named = {
			...input({ ...world, political }),
			polities,
			points: settled,
			routes: namedRoutes(),
			entities: [...RIVERS, ...AREAS],
			faces,
		};
		const all = { ...names, ...lineNames, ...areaNames };
		deriveMap({ ...named, names: all }, caches);
		const steps: DeriveInput[] = [
			{ ...named, names: { ...all, n_fells: 'The Ashen Fells' } },
			{
				...named,
				names: all,
				entities: [
					...RIVERS,
					...AREAS.map((seed) => (seed.id === 'n_wends' ? { ...seed, x: seed.x + 200_000 } : seed)),
				],
			},
			{
				...named,
				...input({
					...world,
					political,
					surface: [...world.surface, op(circle(-700_000, -900_000, 60_000))],
				}),
				names: all,
			},
			{
				...named,
				...input({
					...world,
					political,
					relief: [...world.relief, areaOp(-1_250_000, -380_000, 60_000, 'mountains')],
				}),
				names: all,
			},
		];
		for (const step of steps) {
			const kept = deriveMap(step, caches);
			const fresh = deriveMap(step);
			expect(kept.scene.labels).toEqual(fresh.scene.labels);
		}
	});

	it('sets the same names along lines from what it kept as from nothing, as the land moves a river and names change', {
		timeout: SEVERAL_DERIVES_MS,
	}, async () => {
		const faces = await testFaces();
		const caches = createCaches();
		const named = {
			...input(world),
			points: settled,
			routes: namedRoutes(),
			entities: RIVERS,
			faces,
		};
		deriveMap({ ...named, names: { ...names, ...lineNames } }, caches);
		const steps: DeriveInput[] = [
			{ ...named, names: { ...names, ...lineNames, n_esk: 'Eskwater' } },
			{ ...named, names: { ...names, ...lineNames, e_long: 'Old Road' } },
			{
				...input({
					...world,
					relief: [...world.relief, areaOp(-1_050_000, -140_000, 80_000, 'mountains')],
				}),
				points: settled,
				routes: namedRoutes(),
				entities: RIVERS,
				faces,
				names: { ...names, ...lineNames },
			},
		];
		for (const step of steps) {
			const kept = deriveMap(step, caches);
			const fresh = deriveMap(step);
			expect(kept.scene.labels).toEqual(fresh.scene.labels);
		}
	});
});
