import { afterEach, describe, expect, it, vi } from 'vitest';
import { memoryStorage } from '../testing/memory-storage';
import {
	ACCOUNT_KEPT_PREFIX,
	forgetAccount,
	rememberAccount,
	rememberedAccount,
} from './remembered';

afterEach(() => vi.unstubAllGlobals());

describe('the account a browser remembers', () => {
	it('is none where there is no storage, or what is kept is not an account', () => {
		expect(rememberedAccount()).toBeUndefined();
		rememberAccount({ id: 'u1', name: 'Ada' });
		expect(rememberedAccount()).toBeUndefined();

		const kept = memoryStorage();
		vi.stubGlobal('localStorage', kept);
		for (const value of ['', '{', '"ada"', '{"id":7,"name":"Ada","marks":[]}', '{"id":"u1"}']) {
			kept.setItem('mapkiln:account', value);
			expect(rememberedAccount(), value).toBeUndefined();
		}
	});

	// Others in a world are shown this name, and never the email address that `name` may be.
	it('keeps the name others may see apart from its own, and none where none was chosen', () => {
		vi.stubGlobal('localStorage', memoryStorage());
		rememberAccount({ id: 'u1', name: 'ada@test.invalid' });
		expect(rememberedAccount()?.displayName).toBeUndefined();
		rememberAccount({ id: 'u1', name: 'Ada', displayName: 'Ada' });
		expect(rememberedAccount()?.displayName).toBe('Ada');
	});

	it('keeps only marks it knows, and nothing once forgotten', () => {
		const kept = memoryStorage();
		vi.stubGlobal('localStorage', kept);
		kept.setItem('mapkiln:account', '{"id":"u1","name":"Ada","marks":["staff","owner"]}');
		expect(rememberedAccount()).toEqual({ id: 'u1', name: 'Ada', marks: ['staff'] });
		forgetAccount();
		expect(rememberedAccount()).toBeUndefined();
	});

	it('forgets what a page keeps for the account with it, and when another account signs in', () => {
		const kept = memoryStorage();
		vi.stubGlobal('localStorage', kept);
		const worlds = `${ACCOUNT_KEPT_PREFIX}worlds`;
		rememberAccount({ id: 'u1', name: 'Ada' });
		kept.setItem(worlds, '[]');
		kept.setItem('mapkiln:holds-worlds', 'true');
		rememberAccount({ id: 'u1', name: 'Ada Lane' });
		expect(kept.getItem(worlds)).toBe('[]');
		rememberAccount({ id: 'u2', name: 'Bo' });
		expect(kept.getItem(worlds)).toBeNull();
		kept.setItem(worlds, '[]');
		forgetAccount();
		expect(kept.getItem(worlds)).toBeNull();
		expect(rememberedAccount()).toBeUndefined();
		expect(kept.getItem('mapkiln:holds-worlds')).toBe('true');
	});
});
