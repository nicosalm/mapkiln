import type { RoomSocket } from '@map/sync';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import {
	IDLE_DISCONNECT_MS,
	POINTER_SEND_MS,
	type Presence,
	RoomConnection,
} from './room-connection.svelte';

/** A socket that opens and answers nothing: the provider waits on it, connecting. */
function silentSocket(): RoomSocket {
	return { binaryType: '', send() {}, close() {}, onopen: null, onmessage: null, onclose: null };
}

let hidden = false;
const realHidden = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');

beforeEach(() => {
	vi.useFakeTimers();
	Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
});

afterEach(() => {
	vi.useRealTimers();
	hidden = false;
	if (realHidden) Object.defineProperty(document, 'hidden', realHidden);
});

function connection() {
	const room = new RoomConnection({
		realtimeUrl: 'ws://realtime.test',
		worldId: 'w1',
		doc: new Y.Doc(),
		schema: 1,
		token: async () => 'token',
		user: { id: 'u1', name: 'Ada' },
		createSocket: silentSocket,
	});
	return room;
}

const setHidden = (value: boolean) => {
	hidden = value;
	document.dispatchEvent(new Event('visibilitychange'));
};

describe('room connection', () => {
	it('lets go of the room once the tab has been hidden for long, and connects again when shown', async () => {
		const room = connection();
		await vi.advanceTimersByTimeAsync(0);
		setHidden(true);
		await vi.advanceTimersByTimeAsync(IDLE_DISCONNECT_MS - 1);
		expect(room.state.connection).toBe('connecting');
		await vi.advanceTimersByTimeAsync(1);
		expect(room.state.connection).toBe('paused');
		setHidden(false);
		expect(room.state.connection).toBe('connecting');
		room.destroy();
	});

	it('keeps a connection a tab shown again in time', async () => {
		const room = connection();
		setHidden(true);
		await vi.advanceTimersByTimeAsync(IDLE_DISCONNECT_MS / 2);
		setHidden(false);
		await vi.advanceTimersByTimeAsync(IDLE_DISCONNECT_MS);
		expect(room.state.connection).not.toBe('paused');
		room.destroy();
	});

	it('updates the person’s name at once and keeps their pointer where it was', () => {
		const room = connection();
		room.point({ x: 3, y: 4 });
		room.rename('Ada Lane');
		expect(room.awareness.getLocalState()).toEqual({
			user: { id: 'u1', name: 'Ada Lane' },
			pointer: { x: 3, y: 4 },
		});
		room.destroy();
	});

	it('sends a moving pointer at most every few frames, and always where it came to rest', async () => {
		const room = connection();
		const sent: Presence['pointer'][] = [];
		room.awareness.on('change', () =>
			sent.push((room.awareness.getLocalState() as Presence | null)?.pointer),
		);
		for (let x = 0; x < 10; x += 1) room.point({ x, y: 0 });
		expect(sent).toEqual([{ x: 0, y: 0 }]);
		await vi.advanceTimersByTimeAsync(POINTER_SEND_MS);
		expect(sent).toEqual([
			{ x: 0, y: 0 },
			{ x: 9, y: 0 },
		]);
		room.point(undefined);
		await vi.advanceTimersByTimeAsync(POINTER_SEND_MS);
		expect(sent.at(-1)).toBeUndefined();
		room.destroy();
	});
});
