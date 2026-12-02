import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHEMA_VERSION } from '@map/doc';
import { RoomProvider, type RoomSocket, type RoomState, roomPath } from '@map/sync';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness, type TestHarness } from 'wrangler';
import { Awareness } from 'y-protocols/awareness';
import * as Y from 'yjs';
import { type FakeSupabase, startFakeSupabase } from './fake-supabase';
import { ALLOWED_ORIGIN, waitFor } from './test-client';

const LIMIT_BYTES = 4_000;

let supabase: FakeSupabase;
let harness: TestHarness;
let baseUrl: URL;
const providers: RoomProvider[] = [];

const harnessOptions = () => ({
	root: resolve(dirname(fileURLToPath(import.meta.url)), '..'),
	workers: [
		{
			configPath: './wrangler.jsonc',
			vars: { SUPABASE_URL: supabase.url, DOC_LIMIT_BYTES: LIMIT_BYTES },
			secrets: { SUPABASE_SECRET_KEY: '' },
		},
	],
});

beforeAll(async () => {
	supabase = await startFakeSupabase();
	harness = createTestHarness(harnessOptions());
	({ url: baseUrl } = await harness.listen());
});

afterEach(() => {
	for (const provider of providers.splice(0)) provider.destroy();
});

afterAll(async () => {
	await harness?.close();
	await supabase?.close();
});

const createSocket = (url: string) =>
	new WebSocket(url, { headers: { origin: ALLOWED_ORIGIN } } as never) as unknown as RoomSocket;

function world(...roles: ('owner' | 'editor' | 'viewer')[]) {
	const worldId = randomUUID();
	const users = roles.map((role) => {
		const userId = randomUUID();
		supabase.setRole(worldId, userId, role);
		return userId;
	});
	return { worldId, users };
}

interface Client {
	doc: Y.Doc;
	awareness: Awareness;
	provider: RoomProvider;
	states: RoomState[];
}

function connect(
	worldId: string,
	userId: string | undefined,
	options: { schema?: number; doc?: Y.Doc } = {},
): Client {
	const doc = options.doc ?? new Y.Doc();
	const awareness = new Awareness(doc);
	clearInterval(awareness._checkInterval);
	const states: RoomState[] = [];
	const url = new URL(roomPath(worldId), baseUrl);
	url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
	const provider = new RoomProvider({
		url: url.href,
		doc,
		awareness,
		schema: options.schema ?? SCHEMA_VERSION,
		token: async () => (userId ? supabase.token(userId) : undefined),
		createSocket,
		onChange: (state) => states.push(state),
	});
	providers.push(provider);
	return { doc, awareness, provider, states };
}

const saved = (client: Client) => client.provider.state.synced && !client.provider.state.unsaved;

describe('room provider', () => {
	it('brings two editors together and says when each one’s edits are kept', async () => {
		const { worldId, users } = world('owner', 'editor');
		const offline = new Y.Doc();
		offline.getMap('m').set('drawn', 'before connecting');
		const owner = connect(worldId, users[0], { doc: offline });
		await waitFor(() => saved(owner), 'the owner’s offline edit kept');
		expect(owner.provider.state.role).toBe('owner');
		const editor = connect(worldId, users[1]);
		await waitFor(
			() => editor.doc.getMap('m').get('drawn') === 'before connecting',
			'the stored edit',
		);
		editor.doc.getMap('m').set('river', 'named');
		expect(editor.provider.state.unsaved).toBe(true);
		await waitFor(() => saved(editor), 'the editor’s edit kept');
		await waitFor(() => owner.doc.getMap('m').get('river') === 'named', 'the live edit');
	});

	it('keeps a viewer’s edits on the device, saying why and that they are not saved', async () => {
		const { worldId, users } = world('owner', 'viewer');
		const viewer = connect(worldId, users[1]);
		await waitFor(() => saved(viewer), 'the viewer synced');
		expect(viewer.provider.state.role).toBe('viewer');
		viewer.doc.getMap('m').set('graffiti', 'mine');
		await waitFor(() => viewer.provider.state.rejection === 'read-only', 'the rejection');
		expect(viewer.provider.state.unsaved).toBe(true);
		expect(viewer.doc.getMap('m').get('graffiti')).toBe('mine');
		const owner = connect(worldId, users[0]);
		await waitFor(() => saved(owner), 'the owner synced');
		expect(owner.doc.getMap('m').get('graffiti')).toBeUndefined();
	});

	it('stops for good where the room will refuse again, and says why', async () => {
		const { worldId, users } = world('owner');
		const stranger = connect(worldId, randomUUID());
		const old = connect(worldId, users[0], { schema: SCHEMA_VERSION - 1 });
		const signedOut = connect(worldId, undefined);
		await waitFor(
			() =>
				[stranger, old, signedOut].every(
					(client) => client.provider.state.connection === 'refused',
				),
			'three refusals',
		);
		expect(stranger.provider.state.refusal).toBe('forbidden');
		expect(old.provider.state.refusal).toBe('update-app');
		expect(signedOut.provider.state.refusal).toBe('unauthorized');
		const tries = stranger.states.filter((state) => state.connection === 'connecting').length;
		await new Promise((settle) => setTimeout(settle, 1_000));
		expect(stranger.states.filter((state) => state.connection === 'connecting').length).toBe(tries);
	});

	it('reconnects after the room restarts and sends what was drawn meanwhile', async () => {
		const { worldId, users } = world('owner', 'editor');
		const owner = connect(worldId, users[0]);
		const editor = connect(worldId, users[1]);
		await waitFor(() => saved(owner) && saved(editor), 'both synced');
		await harness.update(harnessOptions());
		await waitFor(() => owner.provider.state.connection !== 'online', 'the drop');
		owner.doc.getMap('m').set('during', 'the restart');
		expect(owner.provider.state.unsaved).toBe(true);
		await waitFor(
			() => saved(owner) && owner.provider.state.connection === 'online',
			'the owner back and kept',
		);
		await waitFor(
			() => editor.doc.getMap('m').get('during') === 'the restart',
			'the edit reaching the other',
		);
	});

	it('takes a paused tab’s presence away, and syncs what it drew while paused', async () => {
		const { worldId, users } = world('owner', 'editor');
		const owner = connect(worldId, users[0]);
		const editor = connect(worldId, users[1]);
		await waitFor(() => saved(owner) && saved(editor), 'both synced');
		owner.awareness.setLocalState({ pointer: [1, 2] });
		await waitFor(
			() => editor.awareness.getStates().has(owner.doc.clientID),
			'the owner’s pointer',
		);
		owner.provider.pause();
		expect(owner.provider.state.connection).toBe('paused');
		await waitFor(() => !editor.awareness.getStates().has(owner.doc.clientID), 'the pointer gone');
		owner.doc.getMap('m').set('while', 'paused');
		owner.provider.resume();
		await waitFor(() => editor.doc.getMap('m').get('while') === 'paused', 'the paused edit');
		await waitFor(() => editor.awareness.getStates().has(owner.doc.clientID), 'the pointer back');
	});
});
