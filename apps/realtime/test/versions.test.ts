import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHEMA_VERSION } from '@map/doc';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness, type TestHarness } from 'wrangler';
import { FAKE_SECRET_KEY, type FakeSupabase, startFakeSupabase } from './fake-supabase';
import { settle, TestClient, waitFor } from './test-client';

let supabase: FakeSupabase;
let harness: TestHarness;

beforeAll(async () => {
	supabase = await startFakeSupabase();
	harness = createTestHarness({
		root: resolve(dirname(fileURLToPath(import.meta.url)), '..'),
		workers: [
			{
				configPath: './wrangler.jsonc',
				// Every first edit after a change is a day's first here.
				vars: { SUPABASE_URL: supabase.url, VERSION_EVERY_MS: 0 },
				secrets: { SUPABASE_SECRET_KEY: FAKE_SECRET_KEY },
			},
		],
	});
	await harness.listen();
});

afterAll(async () => {
	await harness?.close();
	await supabase?.close();
});

async function owner() {
	const worldId = randomUUID();
	const userId = randomUUID();
	supabase.setRole(worldId, userId, 'owner');
	const client = await TestClient.connect(
		(url, init) => harness.getWorker().fetch(url, init),
		worldId,
		{
			token: await supabase.token(userId),
		},
	);
	// The client's answer to the room's first sync, which holds nothing yet, is kept and told.
	await waitFor(() => stored(client) === 1, 'the first sync');
	return { worldId, client };
}

const stored = (client: TestClient) =>
	client.messages.filter(({ type }) => type === 'stored').length;

const versionsOf = (worldId: string) => supabase.versions.filter((row) => row.world_id === worldId);

describe('the versions the room keeps', () => {
	it('keeps the world as it stood before the first edit after a change, once a day has passed', async () => {
		const { worldId, client } = await owner();
		client.map().set('coast', 'drawn');
		await waitFor(() => stored(client) === 2, 'the first edit kept');
		await settle();
		expect(versionsOf(worldId)).toEqual([]);

		client.map().set('river', 'drawn');
		await waitFor(() => versionsOf(worldId).length === 1, 'a version');
		const [first] = versionsOf(worldId);
		expect(first).toMatchObject({ kind: 'daily', schema_version: SCHEMA_VERSION });
		expect(first?.doc_bytes).toBeGreaterThan(0);

		client.map().set('road', 'drawn');
		await waitFor(() => versionsOf(worldId).length === 2, 'a second version');
		expect(versionsOf(worldId)[1]?.doc_bytes).toBeGreaterThan(first?.doc_bytes ?? 0);
		client.close();
	});

	it('keeps none while the world has not changed since its last', async () => {
		const { worldId, client } = await owner();
		client.map().set('coast', 'drawn');
		client.map().set('coast', 'redrawn');
		await waitFor(() => versionsOf(worldId).length === 1, 'a version');
		// What the room holds already changes nothing, but the world changed since that version.
		client.resendState();
		await waitFor(() => versionsOf(worldId).length === 2, 'a version of the last edit');
		client.resendState();
		await waitFor(() => stored(client) === 5, 'the state sent again kept');
		await settle();
		expect(versionsOf(worldId)).toHaveLength(2);
		client.close();
	});
});
