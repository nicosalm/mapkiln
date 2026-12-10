import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetAccount, rememberAccount, rememberedAccount } from './remembered';

function storage(): Storage {
	const kept = new Map<string, string>();
	return {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => void kept.set(key, value),
		removeItem: (key: string) => void kept.delete(key),
	} as unknown as Storage;
}

afterEach(() => vi.unstubAllGlobals());

describe('the account a browser remembers', () => {
	it('is none where there is no storage, or what is kept is not an account', () => {
		expect(rememberedAccount()).toBeUndefined();
		rememberAccount({ id: 'u1', name: 'Ada' });
		expect(rememberedAccount()).toBeUndefined();

		const kept = storage();
		vi.stubGlobal('localStorage', kept);
		for (const value of ['', '{', '"ada"', '{"id":7,"name":"Ada","marks":[]}', '{"id":"u1"}']) {
			kept.setItem('mapkiln:account', value);
			expect(rememberedAccount(), value).toBeUndefined();
		}
	});

	it('keeps only marks it knows, and nothing once forgotten', () => {
		const kept = storage();
		vi.stubGlobal('localStorage', kept);
		kept.setItem('mapkiln:account', '{"id":"u1","name":"Ada","marks":["founder","owner"]}');
		expect(rememberedAccount()).toEqual({ id: 'u1', name: 'Ada', marks: ['founder'] });
		forgetAccount();
		expect(rememberedAccount()).toBeUndefined();
	});
});
