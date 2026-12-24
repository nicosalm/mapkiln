import { atlasStyle, canvasStyle, fantasyPack, terrainGenerator } from '@map/packs';
import { groundSource, RIVERS } from '@map/scene';
import { describe, expect, it } from 'vitest';
import type { AreaOp } from './areas';
import { createCaches, type DeriveInput, deriveMap } from './derive';
import { archipelagoWorld, FIXTURE_EXTENT } from './fixtures';
import { areaOp, input } from './test-derive';
import { circle, op } from './test-fixtures';

const STROKE_RADIUS_M = 200_000;
/** Open country east of the fixture's lake, where rivers run: a marsh painted there holds water beside them. */
const MARSH_AT = { x: -100_000, y: 60_000 };
const MARSH_RADIUS_M = 90_000;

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

	it('carries a marsh’s water in the surface marked as its own, and tells a style’s finer line for it', {
		timeout: SEVERAL_DERIVES_MS,
	}, () => {
		const marshy = {
			...world,
			relief: [...world.relief, areaOp(MARSH_AT.x, MARSH_AT.y, MARSH_RADIUS_M, 'marsh')],
		};
		const drawn = deriveMap({ ...input(marshy), style: canvasStyle }).scene;
		const marks = new Set(
			drawn.items.flatMap(({ rivers }) =>
				rivers
					? Array.from(
							{ length: rivers.stretches.length / RIVERS.values },
							(_, k) => rivers.stretches[(k + 1) * RIVERS.values - 1],
						)
					: [],
			),
		);
		expect(marks).toEqual(new Set([0, 1]));
		expect(drawn.terrain.coast.marshShare).toBe(canvasStyle.terrain.coast.marshShare);
		expect(drawn.terrain.coast.marshShare).toBeLessThan(1);
		// No river of the world without a marsh is marked, and a style that asks for no finer line gets none.
		for (const { rivers } of scene.items) {
			for (let k = RIVERS.values - 1; k < (rivers?.stretches.length ?? 0); k += RIVERS.values) {
				expect(rivers?.stretches[k]).toBe(0);
			}
		}
		expect(scene.terrain.coast.marshShare).toBeUndefined();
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

describe('deriveMap with a plateau', () => {
	const PLATEAU_RADIUS_M = 150_000;
	const ON_IT_RADIUS_M = 70_000;
	const land = op(circle(0, 0, 500_000));
	const plateau = areaOp(0, 0, PLATEAU_RADIUS_M, 'plateau');
	const raiseM = fantasyPack.relief.find(({ id }) => id === 'plateau')?.tableM ?? 0;
	const heightInMiddle = (...relief: AreaOp[]) => {
		const { items, sea, climate } = deriveMap(input({ surface: [land], relief })).scene;
		return groundSource(items, sea, climate).heightAt(0, 0);
	};

	// Regression: a marsh or a lowland took the plateau away, and lay in a pit as deep as the
	// plateau is high.
	it.each(fantasyPack.relief.filter(({ tableM }) => tableM === undefined))(
		'keeps it under $id painted over it',
		({ id, basinM = 0 }) => {
			const height = heightInMiddle(plateau, areaOp(0, 0, ON_IT_RADIUS_M, id));
			expect(height).toBeGreaterThan(raiseM - basinM);
		},
	);

	it('takes it away where it is erased, under what was painted over it too', () => {
		const erased = areaOp(0, 0, ON_IT_RADIUS_M, null);
		const marsh = areaOp(0, 0, ON_IT_RADIUS_M, 'marsh');
		expect(heightInMiddle(plateau, erased)).toBeLessThan(raiseM / 2);
		expect(heightInMiddle(plateau, marsh, erased)).toBeLessThan(raiseM / 2);
	});
});
