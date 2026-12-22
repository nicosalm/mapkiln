import type { RoomState } from '@map/sync';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryStorage } from '../testing/memory-storage';
import { forgetStored, mayHoldUnsent, noteStored, unsentTracker } from './unsent';

const WORLD = 'w1';
const ONLINE: RoomState = { connection: 'online', synced: true, unsaved: false };

beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
afterEach(() => vi.unstubAllGlobals());

describe('a copy that may hold edits its room has not kept', () => {
	it('is any copy not marked stored, each world by itself', () => {
		expect(mayHoldUnsent(WORLD)).toBe(true);
		noteStored(WORLD);
		expect(mayHoldUnsent(WORLD)).toBe(false);
		expect(mayHoldUnsent('w2')).toBe(true);
		forgetStored(WORLD);
		expect(mayHoldUnsent(WORLD)).toBe(true);
	});

	it('is every copy where the browser stores nothing', () => {
		vi.stubGlobal('localStorage', undefined);
		noteStored(WORLD);
		expect(mayHoldUnsent(WORLD)).toBe(true);
	});

	// Regression: a full storage refused the mark of an unsent edit, and the copy read as safe to clear.
	it('is a copy whose mark could not be written because storage is full', () => {
		const full = memoryStorage();
		full.setItem = () => {
			throw new DOMException('full', 'QuotaExceededError');
		};
		vi.stubGlobal('localStorage', full);
		const follow = unsentTracker(WORLD);
		follow({ ...ONLINE, unsaved: true });
		follow(ONLINE);
		expect(mayHoldUnsent(WORLD)).toBe(true);
	});
});

describe('following a connection to a room', () => {
	it('marks the copy stored once the room has its edits, and not from the next edit on', () => {
		const follow = unsentTracker(WORLD);
		follow({ ...ONLINE, unsaved: true });
		expect(mayHoldUnsent(WORLD)).toBe(true);
		follow(ONLINE);
		expect(mayHoldUnsent(WORLD)).toBe(false);
		follow({ ...ONLINE, unsaved: true });
		expect(mayHoldUnsent(WORLD)).toBe(true);
	});

	// A room asks each client for its edits on connecting. Until that answer is stored, the copy may
	// hold edits from an earlier visit, though the connection has caught up.
	it('does not mark a copy before this connection’s own edits are stored', () => {
		const follow = unsentTracker(WORLD);
		follow({ connection: 'connecting', synced: false, unsaved: false });
		follow(ONLINE);
		expect(mayHoldUnsent(WORLD)).toBe(true);
	});

	it('does not mark a copy while the room is out of reach, has not caught up, or takes no edits', () => {
		const follow = unsentTracker(WORLD);
		follow({ ...ONLINE, unsaved: true });
		follow({ connection: 'connecting', synced: true, unsaved: false });
		follow({ connection: 'online', synced: false, unsaved: false });
		follow({ ...ONLINE, unsaved: true, rejection: 'read-only' });
		expect(mayHoldUnsent(WORLD)).toBe(true);
	});
});
