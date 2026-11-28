import { fantasyPack, inkStyle } from '@map/packs';
import { describe, expect, it } from 'vitest';
import { type DeriveInput, deriveMap } from './derive';
import { archipelagoWorld, FIXTURE_EXTENT, FIXTURE_FRAME, FIXTURE_METERS_PER_MM } from './fixtures';
import type { EntitySeed } from './places';
import { inputDigest, restoreScene, snapshotScene } from './scene-snapshot';

const world = archipelagoWorld();
const LAND: EntitySeed = { id: 'e_land', type: 'landmass', x: -900_000, y: 150_000 };
const SEA: EntitySeed = { id: 'e_sea', type: 'water-body', x: 3_500_000, y: -1_500_000 };
const input: DeriveInput = {
	layers: world,
	frame: FIXTURE_FRAME,
	view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
	style: inkStyle,
	content: fantasyPack,
	entities: [LAND, SEA],
};
const BUILD = 'build a';
const derived = deriveMap(input);
const stored = structuredClone(snapshotScene(input, derived, BUILD));

describe('scene snapshots', () => {
	it('gives back the scene for the very input it was derived from', () => {
		expect(restoreScene(stored, input, BUILD)?.scene).toEqual(derived.scene);
		// The same strokes read again from the document are other objects with the same ids.
		const reread = { ...input, layers: structuredClone(world) };
		expect(restoreScene(stored, reread, BUILD)?.scene).toEqual(derived.scene);
	});

	it('gives nothing once a stroke is added, removed or moved to another place in its layer', () => {
		const [first, second, ...rest] = world.cover;
		if (!first || !second) throw new Error('the fixture paints cover');
		const variants = [
			{ ...world, cover: [...world.cover, { ...first, id: 'one_more' }] },
			{ ...world, cover: world.cover.slice(1) },
			{ ...world, cover: [second, first, ...rest] },
		];
		for (const layers of variants) {
			expect(restoreScene(stored, { ...input, layers }, BUILD)).toBeUndefined();
		}
	});

	it('gives nothing under other settings, another scale or another seed', () => {
		const others: DeriveInput[] = [
			{ ...input, settings: { 'weather.rain': 1.4 } },
			{ ...input, view: { ...input.view, metersPerMm: FIXTURE_METERS_PER_MM * 2 } },
			{ ...input, frame: { ...FIXTURE_FRAME, seed: FIXTURE_FRAME.seed + 1 } },
		];
		for (const other of others) {
			expect(inputDigest(other)).not.toBe(inputDigest(input));
			expect(restoreScene(stored, other, BUILD)).toBeUndefined();
		}
	});

	it('gives back where each name stood, and nothing once a seed moves or a name comes or goes', () => {
		expect(derived.places.map(({ id, thing }) => [id, thing?.type])).toEqual([
			['e_land', 'landmass'],
			['e_sea', 'water-body'],
		]);
		expect(restoreScene(stored, input, BUILD)?.places).toEqual(derived.places);
		const moved = { ...LAND, x: LAND.x + FIXTURE_FRAME.quantumM };
		for (const entities of [[moved, SEA], [LAND], [LAND, SEA, { ...SEA, id: 'e_other' }]]) {
			expect(restoreScene(stored, { ...input, entities }, BUILD)).toBeUndefined();
		}
	});

	it('gives nothing once a name changes, and the same whatever faces are at hand', () => {
		const named = { ...input, names: { e_land: 'Aldmark' } };
		const storedNamed = structuredClone(snapshotScene(named, derived, BUILD));
		expect(restoreScene(storedNamed, named, BUILD)).toBeDefined();
		expect(
			restoreScene(storedNamed, { ...input, names: { e_land: 'Eldmark' } }, BUILD),
		).toBeUndefined();
		expect(restoreScene(storedNamed, input, BUILD)).toBeUndefined();
		expect(restoreScene(storedNamed, { ...named, faces: new Map() }, BUILD)).toBeDefined();
	});

	it('gives nothing once a zone is painted, grown, taken away or put under another class', () => {
		const stroke = (id: string) => ({ id, shape: world.cover[0]?.shape ?? [], adds: true });
		const field = { id: 'e_field', classId: 'area', ops: [stroke('zop_1')] };
		const zoned = { ...input, zones: [field] };
		expect(restoreScene(stored, zoned, BUILD)).toBeUndefined();
		const kept = structuredClone(snapshotScene(zoned, deriveMap(zoned), BUILD));
		expect(restoreScene(kept, structuredClone(zoned), BUILD)?.places.at(-1)?.id).toBe('e_field');
		const others = [
			[{ ...field, ops: [...field.ops, stroke('zop_2')] }],
			[{ ...field, ops: [{ ...stroke('zop_1'), id: 'zop_other' }] }],
			[{ ...field, classId: 'march' }],
			[{ ...field, stand: { x: 0, y: 10 } }],
			[{ ...field, id: 'e_other' }],
			[field, { ...field, id: 'e_other' }],
			[],
		];
		for (const zones of others) {
			expect(restoreScene(kept, { ...zoned, zones }, BUILD)).toBeUndefined();
		}
		// A world with no zones reads the same whether it says so or not.
		expect(inputDigest({ ...input, zones: [] })).toBe(inputDigest(input));
	});

	it('gives nothing for a scene another build stored, or for anything damaged', () => {
		expect(restoreScene(stored, input, 'build b')).toBeUndefined();
		expect(restoreScene({ ...stored, derived: {} }, input, BUILD)).toBeUndefined();
		const { places: _, ...nameless } = stored.derived;
		expect(restoreScene({ ...stored, derived: nameless }, input, BUILD)).toBeUndefined();
		expect(restoreScene(undefined, input, BUILD)).toBeUndefined();
		expect(restoreScene('scene', input, BUILD)).toBeUndefined();
	});
});
