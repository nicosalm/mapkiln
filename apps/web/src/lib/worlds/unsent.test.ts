import type { RoomState } from '@map/sync';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryStorage } from '../testing/memory-storage';
import { forgetUnsent, mayHoldUnsent, noteUnsent, unsentTracker } from './unsent';

const WORLD = 'w1';
const ONLINE: RoomState = { connection: 'online', synced: true, unsaved: false };

beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
afterEach(() => vi.unstubAllGlobals());

describe('a copy that may hold edits its room has not kept', () => {
	it('is marked until the mark is taken off, each world by itself', () => {
		expect(mayHoldUnsent(WORLD)).toBe(false);
		noteUnsent(WORLD);
		expect(mayHoldUnsent(WORLD)).toBe(true);
		expect(mayHoldUnsent('w2')).toBe(false);
		forgetUnsent(WORLD);
		expect(mayHoldUnsent(WORLD)).toBe(false);
	});

	it('is every copy where the browser keeps nothing to say otherwise', () => {
		vi.stubGlobal('localStorage', undefined);
		noteUnsent(WORLD);
		expect(mayHoldUnsent(WORLD)).toBe(true);
		expect(mayHoldUnsent('w2')).toBe(true);
	});
});

describe('following a connection to a room', () => {
	it('marks the copy at an edit the room has not stored, and takes the mark off once it has', () => {
		const follow = unsentTracker(WORLD);
		follow({ ...ONLINE, unsaved: true });
		expect(mayHoldUnsent(WORLD)).toBe(true);
		follow(ONLINE);
		expect(mayHoldUnsent(WORLD)).toBe(false);
	});

	// A room asks each client for its edits on connecting: until that answer is stored, a copy
	// marked in an earlier visit may still hold edits, though the connection has caught up.
	it('keeps an earlier visit’s mark until this connection’s own edits are stored', () => {
		noteUnsent(WORLD);
		const follow = unsentTracker(WORLD);
		follow({ connection: 'connecting', synced: false, unsaved: false });
		follow(ONLINE);
		expect(mayHoldUnsent(WORLD)).toBe(true);
		follow({ ...ONLINE, unsaved: true });
		follow(ONLINE);
		expect(mayHoldUnsent(WORLD)).toBe(false);
	});

	it('keeps the mark while the room is out of reach, has not caught up, or takes no edits', () => {
		const follow = unsentTracker(WORLD);
		follow({ ...ONLINE, unsaved: true });
		follow({ connection: 'connecting', synced: true, unsaved: false });
		follow({ connection: 'online', synced: false, unsaved: false });
		follow({ ...ONLINE, unsaved: true, rejection: 'read-only' });
		expect(mayHoldUnsent(WORLD)).toBe(true);
	});
});
