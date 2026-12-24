// The page posts a world to the engine's worker, which so gets a copy of it with every derive.
// A stage that tells what it kept by which objects it was given keeps nothing there.
import { testFaces } from '@map/text/testing';
import { describe, expect, it } from 'vitest';
import { createCaches, deriveMap } from './derive';
import { archipelagoRealms, scatteredPieces, scatteredZones } from './fixtures';
import { archipelagoGoldenInput } from './goldens';
import { asSent, cacheNumbers } from './test-derive';

const ZONES = 4;
const PIECES = 6;
const SCENE_LISTS = ['items', 'lines', 'marks', 'labels', 'overview', 'pieces'] as const;

describe('a world derived again from a copy of itself', () => {
	it('has every stage keep what it made, as when the world is the very objects it was', async () => {
		const world = {
			...archipelagoGoldenInput(await testFaces()),
			zones: scatteredZones(ZONES),
			pieces: scatteredPieces(PIECES, archipelagoRealms().polities),
		};
		const caches = createCaches();
		deriveMap(world, caches);
		const again = deriveMap(world, caches);
		const kept = cacheNumbers(caches);
		expect(kept['routes.found']).toBe(world.routes?.length);
		const copied = deriveMap(asSent(world), caches);
		expect(cacheNumbers(caches)).toEqual(kept);
		for (const list of SCENE_LISTS) {
			const before = again.scene[list] ?? [];
			expect(before.length).toBeGreaterThan(0);
			expect(copied.scene[list]).toHaveLength(before.length);
			before.forEach((item, k) => {
				expect(copied.scene[list]?.[k]).toBe(item);
			});
		}
		expect(copied.scene.sea).toBe(again.scene.sea);
		expect(copied.scene.climate).toBe(again.scene.climate);
	});
});
