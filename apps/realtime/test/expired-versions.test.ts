import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { versionObject } from '@map/sync';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestHarness, type TestHarness } from 'wrangler';
import { HttpStatus, REFRESH_SECRET_HEADER } from '../src/http';
import { FAKE_SECRET_KEY } from './fake-supabase';

const SECRET = 'refresh-secret';
let harness: TestHarness;
let baseUrl: URL;
let blobs: R2Bucket;

beforeAll(async () => {
	harness = createTestHarness({
		root: resolve(dirname(fileURLToPath(import.meta.url)), '..'),
		workers: [
			{
				configPath: './wrangler.jsonc',
				secrets: { SUPABASE_SECRET_KEY: FAKE_SECRET_KEY, ROOM_REFRESH_SECRET: SECRET },
			},
		],
	});
	({ url: baseUrl } = await harness.listen());
	({ BLOBS: blobs } = await harness.getWorker<{ BLOBS: R2Bucket }>().getEnv());
});
afterAll(async () => {
	await harness?.close();
});

const purge = (body: unknown, secret = SECRET) =>
	fetch(new URL(`/versions/purge/${crypto.randomUUID()}`, baseUrl), {
		method: 'POST',
		headers: { [REFRESH_SECRET_HEADER]: secret },
		body: JSON.stringify(body),
	});

async function kept(world: string) {
	const version = crypto.randomUUID();
	await blobs.put(versionObject(world, version), 'a world as it stood');
	return { world, version };
}
const held = async ({ world, version }: { world: string; version: string }) =>
	(await blobs.head(versionObject(world, version))) !== null;

it('deletes the versions Postgres names, and no other', async () => {
	const world = crypto.randomUUID();
	const [gone, stays] = [await kept(world), await kept(world)];
	const elsewhere = await kept(crypto.randomUUID());
	expect((await purge({ versions: [gone, elsewhere] })).status).toBe(HttpStatus.noContent);
	expect(await held(gone)).toBe(false);
	expect(await held(elsewhere)).toBe(false);
	expect(await held(stays)).toBe(true);
});

it('deletes nothing for a stranger, or where a name is not a version’s', async () => {
	const version = await kept(crypto.randomUUID());
	expect((await purge({ versions: [version] }, 'a guess')).status).toBe(HttpStatus.notFound);
	const misnamed = { world: '../cards', version: 'x' };
	expect((await purge({ versions: [version, misnamed] })).status).toBe(HttpStatus.unprocessable);
	expect((await purge({})).status).toBe(HttpStatus.unprocessable);
	expect(await held(version)).toBe(true);
});
