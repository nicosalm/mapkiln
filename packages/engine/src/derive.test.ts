import { atlasStyle, fantasyPack, inkStyle, terrainGenerator } from '@map/packs';
import { describe, expect, it } from 'vitest';
import type { AreaOp } from './areas';
import { createCaches, type DeriveInput, deriveMap } from './derive';
import {
	archipelagoWorld,
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
	scatteredNames,
} from './fixtures';
import { type EntitySeed, PLACES, thingsAt } from './places';
import { circle, op } from './test-fixtures';

const view = { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM };
const base = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack };
const STROKE_RADIUS_M = 200_000;
const CANDIDATE_CORRIDOR_M = 60_000;

function input(layers: Partial<DeriveInput['layers']>): DeriveInput {
	return { ...base, layers: { surface: [], relief: [], cover: [], ...layers } };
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
