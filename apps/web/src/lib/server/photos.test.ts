import { readFileSync } from 'node:fs';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { PHOTO } from '../account/photo';
import { isPhoto, type PhotoBlobs, storePhoto, webpSize } from './photos';

/** A WebP image made for the test: 256 pixels square, lossy, lossless or with alpha, or 300 wide. */
const fixture = (name: string) =>
	new Uint8Array(readFileSync(new URL(`./fixtures/${name}.webp`, import.meta.url)));
const ADA = '11111111-1111-4111-8111-111111111111';

function blobs() {
	const held = new Map<string, Uint8Array>();
	const store = {
		put: vi.fn(async (key: string, bytes: Uint8Array) => {
			held.set(key, bytes);
		}),
		delete: vi.fn(async (key: string) => {
			held.delete(key);
		}),
	};
	return { held, store: store as unknown as PhotoBlobs };
}

const answering = (error?: { hint: string }) =>
	({ rpc: vi.fn(async () => ({ data: null, error: error ?? null })) }) as unknown as SupabaseClient;

describe('a photo uploaded', () => {
	it('is read for its size whichever way the browser wrote the WebP', () => {
		for (const name of ['lossy', 'lossless', 'alpha']) {
			expect(webpSize(fixture(name)), name).toEqual({
				widthPx: PHOTO.sidePx,
				heightPx: PHOTO.sidePx,
			});
		}
		expect(webpSize(fixture('wide'))).toEqual({ widthPx: 300, heightPx: 256 });
	});

	it('is taken only as a WebP image of the one size, under the most it may weigh', () => {
		expect(isPhoto(fixture('lossy'))).toBe(true);
		expect(isPhoto(fixture('wide'))).toBe(false);
		expect(isPhoto(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe(
			false,
		);
		const heavy = new Uint8Array(PHOTO.maxBytes + 1);
		heavy.set(fixture('lossy'));
		expect(isPhoto(heavy)).toBe(false);
	});

	it('is stored under the account’s own prefix, a new name each time, before Postgres names it', async () => {
		const { held, store } = blobs();
		const supabase = answering();
		const first = await storePhoto(store, supabase, ADA, fixture('lossy'));
		const second = await storePhoto(store, supabase, ADA, fixture('lossy'));
		if (!('key' in first) || !('key' in second)) throw new Error('not stored');
		expect(first.key).toMatch(new RegExp(`^avatars/${ADA}/[A-Za-z0-9_-]{22}\\.webp$`));
		expect(second.key).not.toBe(first.key);
		expect(supabase.rpc).toHaveBeenCalledWith('set_photo', { p_key: second.key });
		expect([...held.keys()]).toEqual([first.key, second.key]);
	});

	it('is deleted again where Postgres refuses it, saying why', async () => {
		const { held, store } = blobs();
		expect(
			await storePhoto(store, answering({ hint: 'photoChanges' }), ADA, fixture('lossy')),
		).toEqual({
			refused: 'photoChanges',
		});
		expect(held.size).toBe(0);
		expect(await storePhoto(store, answering(), ADA, fixture('wide'))).toEqual({
			refused: 'invalid',
		});
		expect(store.put).toHaveBeenCalledOnce();
	});
});
