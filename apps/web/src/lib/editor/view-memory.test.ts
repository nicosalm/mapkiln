import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryStorage } from '../testing/memory-storage';
import { KEPT_WORLDS, rememberedView, rememberView } from './view-memory';

const VIEW = { centerX: 120_000, centerY: -40_000, magnification: 3 };
const EDGES = { minX: -4_000_000, minY: -2_000_000, maxX: 4_000_000, maxY: 2_000_000 };
const KEPT = { ...VIEW, edges: EDGES };

describe('where a world was last looked at', () => {
	beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
	afterEach(() => vi.unstubAllGlobals());

	it('is kept by the world, and is none for a world not looked at here', () => {
		expect(rememberedView('w1')).toBeUndefined();
		rememberView('w1', VIEW, EDGES);
		rememberView('w2', { ...VIEW, magnification: 8 }, EDGES);
		expect(rememberedView('w1')).toEqual(KEPT);
		expect(rememberedView('w2')?.magnification).toBe(8);
		rememberView('w1', { ...VIEW, centerX: 0 }, EDGES);
		expect(rememberedView('w1')?.centerX).toBe(0);
	});

	it('is none where nothing can be kept, or what is kept is not a view', () => {
		for (const value of ['', '{', '{"w1":{"centerX":"0","centerY":0,"magnification":2,"at":1}}']) {
			localStorage.setItem('mapkiln:views', value);
			expect(rememberedView('w1'), value).toBeUndefined();
		}
		vi.unstubAllGlobals();
		rememberView('w1', VIEW, EDGES);
		expect(rememberedView('w1')).toBeUndefined();
	});

	it('lets go of the worlds looked at longest ago', () => {
		for (let world = 0; world <= KEPT_WORLDS; world++)
			rememberView(`w${world}`, VIEW, EDGES, world);
		expect(rememberedView('w0')).toBeUndefined();
		expect(rememberedView('w1')).toEqual(KEPT);
		expect(rememberedView(`w${KEPT_WORLDS}`)).toEqual(KEPT);
	});

	it('is read as it always was where it was kept before its edges were', () => {
		localStorage.setItem('mapkiln:views', JSON.stringify({ w1: { ...VIEW, at: 1 } }));
		expect(rememberedView('w1')).toEqual(VIEW);
	});
});
