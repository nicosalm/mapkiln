import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { keepVersion, mirrorWorld, newestVersion } from '../src/mirror';
import { FAKE_SECRET_KEY, type FakeSupabase, startFakeSupabase } from './fake-supabase';

const DOC_BYTES = 1234;
const SCHEMA = 4;

let supabase: FakeSupabase;
beforeAll(async () => {
	supabase = await startFakeSupabase();
});
afterAll(() => supabase.close());

/** R2 as the room uses it, in memory. */
function memoryBlobs() {
	const data = new Map<string, Uint8Array>();
	return {
		data,
		put: async (key: string, value: Uint8Array) => {
			data.set(key, value);
		},
		get: async (key: string) => {
			const value = data.get(key);
			return value ? { arrayBuffer: async () => value.slice().buffer } : null;
		},
		delete: async (key: string) => {
			data.delete(key);
		},
	};
}

const env = (secret: string, blobs = memoryBlobs()) =>
	({ SUPABASE_URL: supabase.url, SUPABASE_SECRET_KEY: secret, BLOBS: blobs }) as unknown as Env;

it('copies the world’s size and last change to Postgres', async () => {
	const worldId = randomUUID();
	await mirrorWorld(env('secret'), worldId, DOC_BYTES);
	const write = supabase.mirrored.find((entry) => entry.worldId === worldId);
	expect(write?.body.doc_bytes).toBe(DOC_BYTES);
	expect(Date.parse(write?.body.updated_at ?? '')).not.toBeNaN();
});

// Regression: an answer of an overloaded Postgres was logged and dropped, and the world's last
// change stayed wrong until its next edit.
it('fails where Postgres could not answer now, for the room to try again, and then writes', async () => {
	const worldId = randomUUID();
	supabase.failNext(1);
	await expect(mirrorWorld(env('secret'), worldId, DOC_BYTES)).rejects.toThrow(
		/Postgres answered 5/,
	);
	expect(supabase.mirrored.some((entry) => entry.worldId === worldId)).toBe(false);
	await mirrorWorld(env('secret'), worldId, DOC_BYTES);
	expect(supabase.mirrored.some((entry) => entry.worldId === worldId)).toBe(true);
});

it('writes nothing without the secret key', async () => {
	const worldId = randomUUID();
	await mirrorWorld(env(''), worldId, 1);
	expect(supabase.mirrored.some((entry) => entry.worldId === worldId)).toBe(false);
});

it('keeps a version where the row lists it, and reads back the newest kept of a world', async () => {
	const worldId = randomUUID();
	const blobs = memoryBlobs();
	const room = env(FAKE_SECRET_KEY, blobs);
	expect(await newestVersion(room, worldId)).toBeUndefined();
	await keepVersion(room, worldId, 'daily', Uint8Array.from([1, 2]), SCHEMA);
	await keepVersion(room, worldId, 'migration', Uint8Array.from([3, 4, 5]), SCHEMA - 1);
	expect(
		supabase.versions.filter((row) => row.world_id === worldId).map(({ kind }) => kind),
	).toEqual(['daily', 'migration']);
	expect(blobs.data.size).toBe(2);
	expect(await newestVersion(room, worldId)).toEqual(Uint8Array.from([3, 4, 5]));
	expect(await newestVersion(env(''), worldId)).toBeUndefined();
});

it('leaves nothing in R2 where the row cannot be written', async () => {
	const worldId = randomUUID();
	const blobs = memoryBlobs();
	supabase.failNext(1);
	await keepVersion(env(FAKE_SECRET_KEY, blobs), worldId, 'daily', Uint8Array.from([1]), SCHEMA);
	expect(blobs.data.size).toBe(0);
});
