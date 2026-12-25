import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entitlements } from '../account/entitlements';
import { forgetAccount } from '../account/remembered';
import { memoryStorage } from '../testing/memory-storage';
import type { CloudWorld } from './cloud';
import { forgetKeptWorld, keepWorlds, keptWorld, keptWorlds } from './kept-worlds';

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

describe('one world kept of an account', () => {
	it('is found by its id for that account alone, and not where it was in the trash', () => {
		vi.stubGlobal('localStorage', memoryStorage());
		keepWorlds('u1', { worlds: [WORLD, { ...WORLD, id: 'w2', deletedAt: 3 }] });
		expect(keptWorld('u1', 'w1')).toEqual(WORLD);
		expect(keptWorld('u1', 'w2')).toBeUndefined();
		expect(keptWorld('u2', 'w1')).toBeUndefined();
	});

	it('is forgotten by itself, the others and what the account may own kept', () => {
		vi.stubGlobal('localStorage', memoryStorage());
		const other = { ...WORLD, id: 'w2' };
		keepWorlds('u1', { worlds: [WORLD, other], entitlements: ENTITLEMENTS });
		forgetKeptWorld('u1', 'w1');
		expect(keptWorlds('u1')).toEqual({ worlds: [other], entitlements: ENTITLEMENTS });
		forgetKeptWorld('u2', 'w2');
		expect(keptWorld('u1', 'w2')).toEqual(other);
	});
});
