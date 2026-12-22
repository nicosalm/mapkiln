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

/** Someone in a world, connected to its room through a harness, their first sync kept and told. */
async function member(worldId: string, role: 'owner' | 'editor', through: TestHarness = harness) {
	const userId = randomUUID();
	supabase.setRole(worldId, userId, role);
	const client = await TestClient.connect(
		(url, init) => through.getWorker().fetch(url, init),
		worldId,
		{
			token: await supabase.token(userId),
		},
	);
	await waitFor(() => stored(client) === 1, 'the first sync');
	return { userId, client };
}

async function owner() {
	const worldId = randomUUID();
	// The client's answer to the room's first sync, which holds nothing yet, is kept and told.
	return { worldId, ...(await member(worldId, 'owner')) };
}

const stored = (client: TestClient) =>
	client.messages.filter(({ type }) => type === 'stored').length;

const versionsOf = (worldId: string) => supabase.versions.filter((row) => row.world_id === worldId);

describe('the versions the room keeps', () => {
	it('keeps the world as it stood before the first edit after a change, once a day has passed', async () => {
		const { worldId, userId, client } = await owner();
		client.map().set('coast', 'drawn');
		await waitFor(() => stored(client) === 2, 'the first edit kept');
		await settle();
		expect(versionsOf(worldId)).toEqual([]);

		client.map().set('river', 'drawn');
		await waitFor(() => versionsOf(worldId).length === 1, 'a version');
		const [first] = versionsOf(worldId);
		expect(first).toMatchObject({
			kind: 'daily',
			schema_version: SCHEMA_VERSION,
			created_by: userId,
		});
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
		// The world changed since that version, but what the room holds already is no edit.
		client.resendState();
		await waitFor(() => stored(client) === 4, 'the state sent again kept');
		await settle();
		expect(versionsOf(worldId)).toHaveLength(1);
		client.close();
	});
});

describe('the versions the room keeps through a day', () => {
	const DAY_MS = 86_400_000;
	let daily: TestHarness;

	beforeAll(async () => {
		daily = createTestHarness({
			root: resolve(dirname(fileURLToPath(import.meta.url)), '..'),
			workers: [
				{
					configPath: './wrangler.jsonc',
					vars: { SUPABASE_URL: supabase.url, VERSION_EVERY_MS: DAY_MS },
					secrets: { SUPABASE_SECRET_KEY: FAKE_SECRET_KEY },
				},
			],
		});
		await daily.listen();
	});

	afterAll(async () => {
		await daily?.close();
	});

	// Regression: a client with a saved copy sends every past deletion on connecting. That counted as
	// an edit, so the day's version was kept before the member had changed anything.
	it('keeps none for a member who only connects with a saved copy, and one before their first edit', async () => {
		const worldId = randomUUID();
		const ada = await member(worldId, 'owner', daily);
		ada.client.map().set('coast', 'drawn');
		ada.client.map().set('coast', 'redrawn');
		await waitFor(() => versionsOf(worldId).length === 1, 'a version before her edits');
		const bob = await member(worldId, 'editor', daily);
		await waitFor(() => bob.client.map().get('coast') === 'redrawn', 'the world as it stands');
		bob.client.resendState();
		await waitFor(() => stored(bob.client) === 2, 'his copy answered');
		await settle();
		expect(versionsOf(worldId)).toHaveLength(1);

		bob.client.map().set('town', 'put');
		await waitFor(() => versionsOf(worldId).length === 2, 'a version before his edits');
		expect(versionsOf(worldId)[1]).toMatchObject({ created_by: bob.userId });
		ada.client.close();
		bob.client.close();
	});

	it('keeps one before each member’s first edit of the day, named for them, and none before their later edits', async () => {
		const worldId = randomUUID();
		const ada = await member(worldId, 'owner', daily);
		// A world just made holds nothing to keep: her first edit is ahead of no version.
		ada.client.map().set('coast', 'drawn');
		await waitFor(() => stored(ada.client) === 2, 'her first edit kept');
		ada.client.map().set('river', 'drawn');
		await waitFor(() => versionsOf(worldId).length === 1, 'a version before her edits');
		ada.client.map().set('road', 'drawn');
		await waitFor(() => stored(ada.client) === 4, 'her later edit kept');

		const bob = await member(worldId, 'editor', daily);
		bob.client.map().set('town', 'put');
		await waitFor(() => versionsOf(worldId).length === 2, 'a version before his edits');
		bob.client.map().set('wood', 'painted');
		await waitFor(() => stored(bob.client) === 3, 'his later edit kept');
		ada.client.map().set('lake', 'drawn');
		await waitFor(() => stored(ada.client) === 5, 'her edit after his kept');
		await settle();

		expect(versionsOf(worldId).map(({ kind, created_by }) => [kind, created_by])).toEqual([
			['daily', ada.userId],
			['daily', bob.userId],
		]);
		// What he can be taken back to holds all she had drawn before he began.
		const [hers, his] = versionsOf(worldId);
		expect(his?.doc_bytes).toBeGreaterThan(hers?.doc_bytes ?? 0);
		ada.client.close();
		bob.client.close();
	});
});
