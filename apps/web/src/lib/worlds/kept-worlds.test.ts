import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entitlements } from '../account/entitlements';
import { forgetAccount } from '../account/remembered';
import { memoryStorage } from '../testing/memory-storage';
import type { CloudWorld } from './cloud';
import { keepWorlds, keptWorlds } from './kept-worlds';

const WORLD: CloudWorld = {
	id: 'w1',
	name: 'Holt',
	role: 'owner',
	ownerId: 'u1',
	createdAt: 1,
	updatedAt: 2,
	visibility: 'link',
	memberCount: 2,
	thumbnailKey: 'thumbnails/w1/3',
};
const ENTITLEMENTS: Entitlements = {
	maxWorlds: 3,
	maxEditors: 2,
	historyDays: 30,
	exportPngPx: 4096,
	features: [],
};

afterEach(() => vi.unstubAllGlobals());

describe('the worlds kept of an account', () => {
	it('are given back to the account they were listed for, and to no other', () => {
		vi.stubGlobal('localStorage', memoryStorage());
		keepWorlds('u1', { worlds: [WORLD], entitlements: ENTITLEMENTS });
		expect(keptWorlds('u1')).toEqual({ worlds: [WORLD], entitlements: ENTITLEMENTS });
		expect(keptWorlds('u2')).toBeUndefined();
	});

	it('go with the account, and are none where what is kept is not a list of worlds', () => {
		const kept = memoryStorage();
		vi.stubGlobal('localStorage', kept);
		keepWorlds('u1', { worlds: [WORLD] });
		forgetAccount();
		expect(keptWorlds('u1')).toBeUndefined();
		kept.setItem(
			'mapkiln:account:worlds',
			JSON.stringify({ accountId: 'u1', value: { worlds: [{ id: 'w1' }] } }),
		);
		expect(keptWorlds('u1')).toBeUndefined();
	});
});
