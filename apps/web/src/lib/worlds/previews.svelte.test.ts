import { thumbnailKey } from '@map/sync';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SnapshotStore } from '../editor/snapshot-store';
import { PREVIEW_CHANNEL } from './picture-format';
import { WorldPreviews } from './previews.svelte';
import { thumbnailUrl } from './thumbnails';

const picture = (text: string, drawnAt?: number) => ({
	key: text,
	drawnAt,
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

	it('shows the thumbnails it is given at once, then the pictures drawn here where those are newer', async () => {
		const key = thumbnailKey('a', 2);
		previews = new WorldPreviews(memoryStore({ a: picture('newer', 3), b: picture('older', 1) }));
		const thumbnails = new Map([
			['a', key],
			['b', thumbnailKey('b', 2)],
		]);
		previews.showThumbnails(thumbnails);
		expect(previews.shown.get('a')?.light).toBe(thumbnailUrl('a', key, 'light'));
		expect(previews.shown.get('b')?.dark).toBe(thumbnailUrl('b', thumbnailKey('b', 2), 'dark'));
		await previews.load(['a', 'b']);
		expect(await read(previews.shown.get('a')?.light)).toBe('newer by day');
		expect(previews.shown.get('b')?.light).toBe(thumbnailUrl('b', thumbnailKey('b', 2), 'light'));
	});

	it('keeps a thumbnail it shows where the picture drawn here is the same drawing', async () => {
		const key = thumbnailKey('a', 2);
		previews = new WorldPreviews(memoryStore({ a: picture('same', 2) }));
		const created = vi.spyOn(URL, 'createObjectURL');
		previews.showThumbnails(new Map([['a', key]]));
		await previews.load(['a']);
		expect(previews.shown.get('a')?.light).toBe(thumbnailUrl('a', key, 'light'));
		expect(created).not.toHaveBeenCalled();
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

	it('keeps no picture that was still being read when the page was left', async () => {
		const store = memoryStore({ a: picture('a') });
		previews = new WorldPreviews(store);
		const make = vi.spyOn(URL, 'createObjectURL');
		const reading = previews.load(['a']);
		previews.destroy();
		await reading;
		expect(make).not.toHaveBeenCalled();
		expect(previews.shown.size).toBe(0);
	});

	it('shows the newer of this browser’s picture and the owner’s thumbnail, and either alone', async () => {
		const [drawnHere, drawnElsewhere] = [2000, 3000];
		const [older, newer, undated, alone, remote] = [0xa, 0xb, 0xc, 0xd, 0xe].map(
			(n) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`,
		) as [string, string, string, string, string];
		const store = memoryStore({
			[older]: picture('older', drawnHere),
			[newer]: picture('newer', drawnElsewhere + 1),
			[undated]: picture(undated),
			[alone]: picture('alone', drawnHere),
		});
		const thumbnails = new Map(
			[older, newer, undated, remote].map((id) => [id, thumbnailKey(id, drawnElsewhere)]),
		);
		previews = new WorldPreviews(store);
		const release = vi.spyOn(URL, 'revokeObjectURL');
		await previews.load([older, newer, undated, alone, remote], thumbnails);
		const thumbnail = (id: string) => thumbnailUrl(id, thumbnailKey(id, drawnElsewhere), 'dark');
		expect(previews.shown.get(older)?.dark).toBe(thumbnail(older));
		expect(previews.shown.get(undated)?.dark).toBe(thumbnail(undated));
		expect(previews.shown.get(remote)?.dark).toBe(thumbnail(remote));
		expect(await read(previews.shown.get(newer)?.dark)).toBe('newer by night');
		expect(await read(previews.shown.get(alone)?.dark)).toBe('alone by night');
		// A thumbnail's address is no object of this page's to let go of.
		await previews.load([remote]);
		expect(release).not.toHaveBeenCalled();
		expect(previews.shown.get(remote)?.light).toBe(
			thumbnailUrl(remote, thumbnailKey(remote, drawnElsewhere), 'light'),
		);
	});
});
