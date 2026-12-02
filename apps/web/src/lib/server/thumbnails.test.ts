import { thumbnailKey, thumbnailObject } from '@map/sync';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { THUMBNAIL } from '../worlds/thumbnails';
import {
	type Blobs,
	readThumbnail,
	readUpload,
	storeThumbnail,
	type ThumbnailUpload,
} from './thumbnails';

const WORLD = '00000000-0000-4000-8000-000000000001';
const webp = (text: string) => new TextEncoder().encode(`RIFF\0\0\0\0WEBP${text}`);

function memoryBlobs(): Blobs & { data: Map<string, string> } {
	const data = new Map<string, string>();
	return {
		data,
		put: (async (key: string, value: Uint8Array) => {
			data.set(key, new TextDecoder().decode(value));
		}) as unknown as Blobs['put'],
		get: (async (key: string) =>
			data.has(key) ? { body: data.get(key) } : null) as unknown as Blobs['get'],
		delete: (async (keys: string | string[]) => {
			for (const key of [keys].flat()) data.delete(key);
		}) as unknown as Blobs['delete'],
	};
}

/** Postgres as one person sees it: their role in the world, its key, and what `set_thumbnail` answers. */
function person(
	role: string,
	key: string | null,
	answer: { data?: string | null; error?: unknown } = {},
) {
	const rpc = (name: string) =>
		name === 'my_worlds'
			? { eq: async () => ({ data: [{ role, thumbnail_key: key }], error: null }) }
			: Promise.resolve({ data: answer.data ?? null, error: answer.error ?? null });
	return { rpc } as unknown as SupabaseClient;
}

const upload = (drawnAtMs: number): ThumbnailUpload => ({
	drawnAtMs,
	pictures: { light: webp(`${drawnAtMs} by day`), dark: webp(`${drawnAtMs} by night`) },
});

function form(fields: Record<string, string | Uint8Array>): FormData {
	const data = new FormData();
	for (const [name, value] of Object.entries(fields)) {
		data.set(name, typeof value === 'string' ? value : new Blob([value as BlobPart]));
	}
	return data;
}

describe('readUpload', () => {
	it('takes one WebP picture per scheme and when they were drawn', async () => {
		const read = await readUpload(form({ drawnAt: '42', light: webp('day'), dark: webp('night') }));
		expect(read?.drawnAtMs).toBe(42);
		expect(new TextDecoder().decode(read?.pictures.dark)).toContain('night');
	});

	it('refuses a missing scheme, another kind of file, one too large, or no time', async () => {
		const tooLarge = new Uint8Array(THUMBNAIL.maxBytes + 1);
		tooLarge.set(webp(''));
		const refused: Record<string, string | Uint8Array>[] = [
			{ drawnAt: '42', light: webp('day') },
			{ drawnAt: '42', light: webp('day'), dark: new TextEncoder().encode('<svg/>') },
			{ drawnAt: '42', light: webp('day'), dark: tooLarge },
			{ drawnAt: 'soon', light: webp('day'), dark: webp('night') },
			{ light: webp('day'), dark: webp('night') },
		];
		for (const fields of refused) {
			expect(await readUpload(form(fields))).toBeUndefined();
		}
	});
});

describe('storeThumbnail', () => {
	it('writes the owner’s pictures, then deletes the ones they replace', async () => {
		const blobs = memoryBlobs();
		const old = thumbnailKey(WORLD, 1);
		blobs.data.set(thumbnailObject(old, 'light'), 'old');
		blobs.data.set(thumbnailObject(old, 'dark'), 'old');
		expect(await storeThumbnail(blobs, person('owner', old, { data: old }), WORLD, upload(2))).toBe(
			true,
		);
		expect([...blobs.data.keys()].sort()).toEqual([
			thumbnailObject(thumbnailKey(WORLD, 2), 'dark'),
			thumbnailObject(thumbnailKey(WORLD, 2), 'light'),
		]);
	});

	it('writes nothing for anyone but the owner, and takes back what Postgres would not name', async () => {
		const blobs = memoryBlobs();
		expect(await storeThumbnail(blobs, person('editor', null), WORLD, upload(2))).toBe(false);
		expect(
			await storeThumbnail(
				blobs,
				person('owner', null, { error: { code: '42501' } }),
				WORLD,
				upload(2),
			),
		).toBe(false);
		expect(blobs.data.size).toBe(0);
	});
});

describe('readThumbnail', () => {
	it('gives the owner the picture the world names, and no one else any', async () => {
		const blobs = memoryBlobs();
		const key = thumbnailKey(WORLD, 2);
		blobs.data.set(thumbnailObject(key, 'dark'), 'night');
		expect((await readThumbnail(blobs, person('owner', key), WORLD, 'dark'))?.key).toBe(key);
		expect(await readThumbnail(blobs, person('editor', key), WORLD, 'dark')).toBeUndefined();
		expect(await readThumbnail(blobs, person('owner', null), WORLD, 'dark')).toBeUndefined();
	});
});
