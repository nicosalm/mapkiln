import { fantasyPack, inkStyle } from '@map/packs';
import { describe, expect, it } from 'vitest';
import { type DeriveInput, deriveMap } from './derive';
import { archipelagoWorld, FIXTURE_EXTENT, FIXTURE_FRAME, FIXTURE_METERS_PER_MM } from './fixtures';
import { inputDigest, restoreScene, snapshotScene } from './scene-snapshot';

const world = archipelagoWorld();
const input: DeriveInput = {
	layers: world,
	frame: FIXTURE_FRAME,
	view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
	style: inkStyle,
	content: fantasyPack,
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

	it('gives nothing for a scene another build stored, or for anything damaged', () => {
		expect(restoreScene(stored, input, 'build b')).toBeUndefined();
		expect(restoreScene({ ...stored, derived: {} }, input, BUILD)).toBeUndefined();
		expect(restoreScene(undefined, input, BUILD)).toBeUndefined();
		expect(restoreScene('scene', input, BUILD)).toBeUndefined();
	});
});
