import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SnapshotStore } from '../editor/snapshot-store';
import { PREVIEW_CHANNEL } from './preview';
import { WorldPreviews } from './previews.svelte';

const picture = (text: string) => ({
	key: text,
	picture: {
		light: new Blob([`${text} by day`], { type: 'image/webp' }),
		dark: new Blob([`${text} by night`], { type: 'image/webp' }),
	},
});

function memoryStore(
	stored: Record<string, unknown>,
): SnapshotStore & { data: Map<string, unknown> } {
	const data = new Map(Object.entries(stored));
	return {
		data,
		load: async (id) => data.get(id),
		save: async (id, snapshot) => {
			data.set(id, snapshot);
		},
		remove: async (id) => {
			data.delete(id);
		},
	};
}

const read = async (address: string | undefined) => (await fetch(address ?? '')).text();
let previews: WorldPreviews | undefined;

afterEach(() => {
	previews?.destroy();
	vi.restoreAllMocks();
});

describe('world previews', () => {
	it('reads each world’s picture in both color schemes, as addresses an image can show', async () => {
		previews = new WorldPreviews(memoryStore({ a: picture('a'), b: picture('b') }));
		expect(previews.shown.size).toBe(0);
		await previews.load(['a', 'b', 'none']);
		expect([...previews.shown.keys()]).toEqual(['a', 'b']);
		expect(await read(previews.shown.get('a')?.light)).toBe('a by day');
		expect(await read(previews.shown.get('a')?.dark)).toBe('a by night');
		expect(await read(previews.shown.get('b')?.dark)).toBe('b by night');
	});

	it('shows none for a world whose stored picture is not one', async () => {
		const stored = { torn: { key: 'k', picture: { light: new Blob(['x']) } }, odd: 'text' };
		previews = new WorldPreviews(memoryStore(stored));
		await previews.load(['torn', 'odd']);
		expect(previews.shown.size).toBe(0);
	});

	it('reads a world’s picture again when the engine says it stored a new one', async () => {
		const store = memoryStore({ a: picture('first') });
		previews = new WorldPreviews(store);
		await previews.load(['a']);
		const before = previews.shown.get('a')?.light;
		const release = vi.spyOn(URL, 'revokeObjectURL');
		store.data.set('a', picture('second'));
		const engine = new BroadcastChannel(PREVIEW_CHANNEL);
		engine.postMessage('a');
		await expect.poll(() => previews?.shown.get('a')?.light).not.toBe(before);
		engine.close();
		expect(await read(previews.shown.get('a')?.light)).toBe('second by day');
		// The pictures it replaced are let go of.
		expect(release).toHaveBeenCalledWith(before);
	});

	it('drops the picture of a world that has lost it, and lets go of every picture in the end', async () => {
		const store = memoryStore({ a: picture('a'), b: picture('b') });
		previews = new WorldPreviews(store);
		await previews.load(['a', 'b']);
		store.data.delete('a');
		await previews.load(['a']);
		expect([...previews.shown.keys()]).toEqual(['b']);
		const release = vi.spyOn(URL, 'revokeObjectURL');
		const held = Object.values(previews.shown.get('b') ?? {});
		previews.destroy();
		expect(previews.shown.size).toBe(0);
		for (const address of held) expect(release).toHaveBeenCalledWith(address);
	});
});
