import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { mirrorWorld } from '../src/mirror';
import { type FakeSupabase, startFakeSupabase } from './fake-supabase';

const DOC_BYTES = 1234;

let supabase: FakeSupabase;
beforeAll(async () => {
	supabase = await startFakeSupabase();
});
afterAll(() => supabase.close());

const env = (secret: string) =>
	({ SUPABASE_URL: supabase.url, SUPABASE_SECRET_KEY: secret }) as unknown as Env;

it('copies the world’s size and last change to Postgres', async () => {
	const worldId = randomUUID();
	await mirrorWorld(env('secret'), worldId, DOC_BYTES);
	const write = supabase.mirrored.find((entry) => entry.worldId === worldId);
	expect(write?.body.doc_bytes).toBe(DOC_BYTES);
	expect(Date.parse(write?.body.updated_at ?? '')).not.toBeNaN();
});

it('writes nothing without the secret key', async () => {
	const worldId = randomUUID();
	await mirrorWorld(env(''), worldId, 1);
	expect(supabase.mirrored.some((entry) => entry.worldId === worldId)).toBe(false);
});
