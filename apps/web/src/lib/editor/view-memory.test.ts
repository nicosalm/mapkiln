import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEPT_WORLDS, rememberedView, rememberView } from './view-memory';

const VIEW = { centerX: 120_000, centerY: -40_000, magnification: 3 };

function storage(): Storage {
	const kept = new Map<string, string>();
	return {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => void kept.set(key, value),
	} as unknown as Storage;
}

describe('where a world was last looked at', () => {
	beforeEach(() => vi.stubGlobal('localStorage', storage()));
	afterEach(() => vi.unstubAllGlobals());

	it('is kept by the world, and is none for a world not looked at here', () => {
		expect(rememberedView('w1')).toBeUndefined();
		rememberView('w1', VIEW);
		rememberView('w2', { ...VIEW, magnification: 8 });
		expect(rememberedView('w1')).toEqual(VIEW);
		expect(rememberedView('w2')?.magnification).toBe(8);
		rememberView('w1', { ...VIEW, centerX: 0 });
		expect(rememberedView('w1')?.centerX).toBe(0);
	});

	it('is none where nothing can be kept, or what is kept is not a view', () => {
		for (const value of ['', '{', '{"w1":{"centerX":"0","centerY":0,"magnification":2,"at":1}}']) {
			localStorage.setItem('mapkiln:views', value);
			expect(rememberedView('w1'), value).toBeUndefined();
		}
		vi.unstubAllGlobals();
		rememberView('w1', VIEW);
		expect(rememberedView('w1')).toBeUndefined();
	});

	it('lets go of the worlds looked at longest ago', () => {
		for (let world = 0; world <= KEPT_WORLDS; world++) rememberView(`w${world}`, VIEW, world);
		expect(rememberedView('w0')).toBeUndefined();
		expect(rememberedView('w1')).toEqual(VIEW);
		expect(rememberedView(`w${KEPT_WORLDS}`)).toEqual(VIEW);
	});
});
