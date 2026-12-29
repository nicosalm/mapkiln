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

/** Someone else comes into the world. */
function join(room: RoomConnection, id = 7) {
	room.awareness.states.set(id, { user: { id: `u${id}`, name: 'Bo' } });
	room.awareness.emit('change', [{ added: [id], updated: [], removed: [] }, 'remote']);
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
		join(room);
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
		join(room);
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

	it('sends no pointer while no one else is there, and where it is to whoever comes', async () => {
		const room = connection();
		const state = () => room.awareness.getLocalState() as Presence;
		let sent = 0;
		room.awareness.on('update', (_: unknown, origin: unknown) => {
			if (origin === 'local') sent += 1;
		});
		for (let x = 0; x < 10; x += 1) {
			room.point({ x, y: 0 });
			await vi.advanceTimersByTimeAsync(POINTER_SEND_MS);
		}
		expect(sent).toBe(0);
		join(room);
		expect(state().pointer).toEqual({ x: 9, y: 0 });
		room.destroy();
	});

	// Regression: a room that had slept forgot who was in it, and someone alone there whose pointer
	// had not moved since told it nothing, so whoever came next saw no one.
	it('shows itself again to whoever comes, though its pointer is where it was', () => {
		const room = connection();
		let sent = 0;
		room.awareness.on('update', (_: unknown, origin: unknown) => {
			if (origin === 'local') sent += 1;
		});
		join(room);
		expect(sent).toBe(1);
		join(room, 8);
		expect(sent).toBe(2);
		room.destroy();
	});

	it('tells what is held at the pointer’s pace, and that it is let go at once', async () => {
		const room = connection();
		join(room);
		const state = () => room.awareness.getLocalState() as Presence;
		room.point({ x: 1, y: 1 });
		room.hold({ id: 'e_host', x: 1, y: 2 });
		expect(state().holding).toBeUndefined();
		await vi.advanceTimersByTimeAsync(POINTER_SEND_MS);
		expect(state()).toMatchObject({
			pointer: { x: 1, y: 1 },
			holding: { id: 'e_host', x: 1, y: 2 },
		});
		room.hold({ id: 'e_host', x: 5, y: 2 });
		room.hold(undefined);
		expect(state().holding).toBeUndefined();
		expect(state().pointer).toEqual({ x: 1, y: 1 });
		await vi.advanceTimersByTimeAsync(POINTER_SEND_MS * 2);
		expect(state().holding).toBeUndefined();
		room.destroy();
	});

	it('tells what the keyboard carries, with no pointer over the map', () => {
		const room = connection();
		join(room);
		room.hold({ id: 'e_host', x: 5, y: 2 });
		expect(room.awareness.getLocalState()).toMatchObject({ holding: { id: 'e_host', x: 5, y: 2 } });
		room.destroy();
	});

	it('reads what others hold only where it can be read', () => {
		const room = connection();
		const from = (id: number, holding: unknown) => {
			room.awareness.states.set(id, { user: { id: `u${id}`, name: 'Bo' }, holding });
		};
		from(7, { id: 'e_host', x: 1, y: 2 });
		from(8, { id: 'e_host', x: 'east', y: Number.NaN });
		from(9, 'a sword');
		room.awareness.emit('change', [{ added: [7, 8, 9], updated: [], removed: [] }, 'remote']);
		expect(room.others.get(7)?.holding).toEqual({ id: 'e_host', x: 1, y: 2 });
		expect(room.others.get(8)?.holding).toBeUndefined();
		expect(room.others.get(9)?.holding).toBeUndefined();
		room.destroy();
	});
});
