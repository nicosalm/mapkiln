import { afterEach, describe, expect, it, vi } from 'vitest';
import { storageKept } from './storage';

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('storageKept', () => {
	it('says what the browser says, without asking it for anything', async () => {
		const persist = vi.fn(async () => true);
		for (const kept of [true, false]) {
			vi.stubGlobal('navigator', { storage: { persisted: async () => kept, persist } });
			expect(await storageKept()).toBe(kept);
		}
		expect(persist).not.toHaveBeenCalled();
	});

	it('says nothing where the browser cannot tell', async () => {
		vi.stubGlobal('navigator', {});
		expect(await storageKept()).toBeUndefined();
		vi.stubGlobal('navigator', {
			storage: {
				persisted: async () => {
					throw new Error('blocked');
				},
			},
		});
		expect(await storageKept()).toBeUndefined();
	});
});
