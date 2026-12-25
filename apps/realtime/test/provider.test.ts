import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHEMA_VERSION } from '@map/doc';
import {
	RemoteChange,
	RoomProvider,
	type RoomSocket,
	type RoomState,
	roomPath,
	thumbnailKey,
	thumbnailObject,
} from '@map/sync';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness, type TestHarness } from 'wrangler';
import { Awareness } from 'y-protocols/awareness';
import * as Y from 'yjs';
import { HttpStatus, REFRESH_SECRET_HEADER } from '../src/http';
import { browserlessConfig } from './browserless-config';
import { FAKE_SECRET_KEY, type FakeSupabase, startFakeSupabase } from './fake-supabase';
import { ALLOWED_ORIGIN, settle, waitFor } from './test-client';

const LIMIT_BYTES = 4_000;
const REFRESH_SECRET = 'refresh-secret';
/** The room reads everyone's roles and whether the world is in the trash: two calls. */
const ROLE_READS = 2;

let supabase: FakeSupabase;
let harness: TestHarness;
let baseUrl: URL;
const providers: RoomProvider[] = [];

const harnessOptions = () => ({
	root: resolve(dirname(fileURLToPath(import.meta.url)), '..'),
	workers: [
		{
			configPath: browserlessConfig(),
			vars: { SUPABASE_URL: supabase.url, DOC_LIMIT_BYTES: LIMIT_BYTES },
			secrets: { SUPABASE_SECRET_KEY: FAKE_SECRET_KEY, ROOM_REFRESH_SECRET: REFRESH_SECRET },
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
	options: {
		schema?: number;
		doc?: Y.Doc;
		publicToken?: string;
		/** The tokens this client gives, where the test chooses them. */
		token?: () => Promise<string | undefined>;
	} = {},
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
		token: options.token ?? (async () => (userId ? supabase.token(userId) : undefined)),
		publicToken: options.publicToken,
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

	it('lets in someone whose token had run out on the fresh one it asks for next, and stops when that one is refused too', async () => {
		const { worldId, users } = world('editor');
		const userId = users[0] as string;
		let asked = 0;
		const stale = connect(worldId, userId, {
			token: () => supabase.token(userId, { expired: asked++ === 0 }),
		});
		await waitFor(() => stale.provider.state.connection === 'online', 'let in on the second token');
		expect(asked).toBe(2);
		const expired = connect(worldId, userId, {
			token: () => supabase.token(userId, { expired: true }),
		});
		await waitFor(() => expired.provider.state.connection === 'refused', 'refused for good');
		expect(expired.provider.state.refusal).toBe('unauthorized');
	});

	it('comes back in by itself once Supabase can be asked again', async () => {
		const { worldId, users } = world('owner');
		supabase.failNext(1);
		const owner = connect(worldId, users[0]);
		await waitFor(() => owner.provider.state.synced, 'a sync after the outage');
		expect(owner.provider.state.connection).toBe('online');
		expect(owner.states.some((state) => state.connection === 'refused')).toBe(false);
	});

	it('sends everyone back through the handshake when it cannot ask who may stay', async () => {
		const { worldId, users } = world('owner', 'editor');
		const owner = connect(worldId, users[0]);
		const editor = connect(worldId, users[1]);
		await waitFor(() => saved(owner) && editor.provider.state.synced, 'both synced');
		supabase.setRole(worldId, users[1] as string, undefined);
		supabase.failNext(ROLE_READS);
		expect(await tellRoom(worldId, 'refresh')).toBe(HttpStatus.noContent);
		await waitFor(
			() => editor.provider.state.connection === 'refused',
			'the one removed turned away on coming back',
		);
		expect(editor.provider.state.refusal).toBe('forbidden');
		await waitFor(
			() => owner.states.filter((state) => state.connection === 'online').length > 1,
			'the owner back in',
		);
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
		owner.awareness.setLocalState({ user: { id: users[0], name: 'Owner' }, pointer: [1, 2] });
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

	it('says saved again after a pause that came before the room stored an edit', async () => {
		const { worldId, users } = world('owner');
		const owner = connect(worldId, users[0]);
		await waitFor(() => saved(owner), 'synced');
		owner.doc.getMap('m').set('sent', 'just before the pause');
		owner.provider.pause();
		owner.provider.resume();
		await waitFor(() => saved(owner), 'saved after the pause');
	});

	it('tells each member who made a change the room passes on, a removal too, and tells a visitor of no one', async () => {
		const { worldId, users } = world('owner', 'editor');
		supabase.setPublicLink(worldId, 'seen-by-link');
		const owner = connect(worldId, users[0]);
		const editor = connect(worldId, users[1]);
		const visitor = connect(worldId, undefined, { publicToken: 'seen-by-link' });
		await waitFor(() => saved(owner) && saved(editor), 'both members in');
		await waitFor(() => visitor.provider.state.synced, 'the visitor in');
		const heard = (client: Client) => {
			const from: (string | undefined)[] = [];
			client.doc.on('afterTransaction', (transaction: Y.Transaction) => {
				if (transaction.origin instanceof RemoteChange) from.push(transaction.origin.userId);
			});
			return from;
		};
		const byEditor = heard(editor);
		const byOwner = heard(owner);
		const byVisitor = heard(visitor);
		owner.doc.getMap('m').set('coast', 'drawn');
		await waitFor(() => editor.doc.getMap('m').get('coast') === 'drawn', 'the owner’s edit');
		owner.doc.getMap('m').delete('coast');
		await waitFor(() => !editor.doc.getMap('m').has('coast'), 'the owner’s removal');
		await waitFor(() => !visitor.doc.getMap('m').has('coast'), 'the removal, to the visitor');
		expect(byEditor).toEqual([users[0], users[0]]);
		expect(byVisitor).toEqual([undefined, undefined]);
		editor.doc.getMap('m').set('river', 'named');
		await waitFor(() => owner.doc.getMap('m').get('river') === 'named', 'the editor’s edit');
		expect(byOwner).toEqual([users[1]]);
	});

	it('opens a world to anyone with its public link, to view, unseen and seeing no one', async () => {
		const { worldId, users } = world('owner');
		supabase.setPublicLink(worldId, 'open-sesame');
		const owner = connect(worldId, users[0]);
		owner.doc.getMap('m').set('coast', 'drawn');
		owner.awareness.setLocalState({ user: { id: users[0], name: 'Owner' } });
		await waitFor(() => saved(owner), 'the owner’s edit kept');
		const visitor = connect(worldId, undefined, { publicToken: 'open-sesame' });
		await waitFor(
			() => visitor.doc.getMap('m').get('coast') === 'drawn',
			'the world, to the visitor',
		);
		expect(visitor.provider.state.role).toBe('viewer');
		visitor.awareness.setLocalState({ user: { id: 'anon', name: 'Visitor' } });
		visitor.doc.getMap('m').set('graffiti', 'mine');
		await waitFor(() => visitor.provider.state.rejection === 'read-only', 'the refusal');
		await settle();
		expect(owner.doc.getMap('m').get('graffiti')).toBeUndefined();
		expect(owner.awareness.getStates().has(visitor.doc.clientID)).toBe(false);
		expect(visitor.awareness.getStates().has(owner.doc.clientID)).toBe(false);
		const wrong = connect(worldId, undefined, { publicToken: 'not-the-link' });
		await waitFor(() => wrong.provider.state.connection === 'refused', 'a wrong link refused');
		expect(wrong.provider.state.refusal).toBe('forbidden');
	});

	it('hears from Postgres when sharing changes: a role changed applies at once, a removal or a closed link turns people away', async () => {
		const { worldId, users } = world('owner', 'editor', 'viewer');
		supabase.setPublicLink(worldId, 'open');
		const [ownerId, editorId, viewerId] = users as [string, string, string];
		const editor = connect(worldId, editorId);
		const viewer = connect(worldId, viewerId);
		const visitor = connect(worldId, undefined, { publicToken: 'open' });
		await waitFor(
			() => [editor, viewer, visitor].every((client) => client.provider.state.synced),
			'all synced',
		);
		expect(await refresh(worldId, 'wrong-secret')).toBe(HttpStatus.notFound);

		supabase.setRole(worldId, editorId, 'viewer');
		supabase.setRole(worldId, viewerId, undefined);
		supabase.setPublicLink(worldId, undefined);
		expect(await refresh(worldId)).toBe(HttpStatus.noContent);
		await waitFor(() => editor.provider.state.role === 'viewer', 'the editor made a viewer');
		await waitFor(() => viewer.provider.state.connection === 'refused', 'the viewer removed');
		await waitFor(() => visitor.provider.state.connection === 'refused', 'the visitor turned away');
		editor.doc.getMap('m').set('after', 'demotion');
		await waitFor(
			() => editor.provider.state.rejection === 'read-only',
			'the demoted editor refused',
		);

		supabase.setRole(worldId, editorId, 'editor');
		await refresh(worldId);
		await waitFor(() => editor.provider.state.role === 'editor', 'made an editor again');
		expect(editor.provider.state.rejection).toBeUndefined();
		const owner = connect(worldId, ownerId);
		await waitFor(() => saved(owner), 'the owner synced');
		expect(owner.doc.getMap('m').get('after')).toBeUndefined();
	});
	it('empties for good when Postgres says the world is gone: everyone turned away, nothing kept, in R2 either', async () => {
		const { worldId, users } = world('owner', 'editor');
		const owner = connect(worldId, users[0]);
		owner.doc.getMap('m').set('coast', 'drawn');
		const editor = connect(worldId, users[1]);
		await waitFor(
			() => saved(owner) && editor.doc.getMap('m').get('coast') === 'drawn',
			'both synced',
		);
		const { BLOBS } = await harness.getWorker<{ BLOBS: R2Bucket }>().getEnv();
		const kept = thumbnailObject(thumbnailKey(worldId, 1), 'light');
		const elsewhere = thumbnailObject(thumbnailKey(randomUUID(), 1), 'light');
		await Promise.all([BLOBS.put(kept, 'picture'), BLOBS.put(elsewhere, 'picture')]);
		expect(await tellRoom(worldId, 'purge', 'wrong-secret')).toBe(HttpStatus.notFound);
		expect(await BLOBS.head(kept)).not.toBeNull();
		expect(await tellRoom(worldId, 'purge')).toBe(HttpStatus.noContent);
		expect(await BLOBS.head(kept)).toBeNull();
		expect(await BLOBS.head(elsewhere)).not.toBeNull();
		await waitFor(
			() => [owner, editor].every((client) => client.provider.state.connection === 'refused'),
			'everyone turned away',
		);
		const fresh = connect(worldId, users[0]);
		await waitFor(() => fresh.provider.state.synced, 'a fresh sync');
		expect(fresh.provider.state.docBytes).toBe(0);
		expect(fresh.doc.getMap('m').get('coast')).toBeUndefined();
	});
});

describe('a card Postgres asks for', () => {
	const askForCard = (
		worldId: string,
		secret = REFRESH_SECRET,
		body: object = { token: 'token' },
	) =>
		fetch(new URL(`${roomPath(worldId)}/card`, baseUrl), {
			method: 'POST',
			headers: { [REFRESH_SECRET_HEADER]: secret },
			body: JSON.stringify(body),
		}).then(({ status }) => status);
	const toldOf = (worldId: string) =>
		supabase.mirrored.filter((entry) => entry.worldId === worldId).length;
	/** Well past the moment the room's alarm rings for a card, and well before it would for a change. */
	const RUNG_MS = 1_500;

	// Regression: the answer waited for the drawing, and Postgres, which sends its messages in
	// turns, told no room of anything until then. A world told of as changed is drawn again.
	it('is answered before it is drawn, and says of no world that it has changed', async () => {
		const { worldId, users } = world('owner');
		const owner = connect(worldId, users[0]);
		await waitFor(() => owner.provider.state.synced, 'the owner in the room');
		expect(await askForCard(worldId)).toBe(HttpStatus.noContent);
		await new Promise((resolve) => setTimeout(resolve, RUNG_MS));
		expect(toldOf(worldId)).toBe(0);
	});

	it('leaves Postgres to be told of a change that it was yet to be', async () => {
		const { worldId, users } = world('owner');
		const owner = connect(worldId, users[0]);
		await waitFor(() => owner.provider.state.synced, 'the owner in the room');
		owner.doc.getMap('m').set('coast', 1);
		await waitFor(() => !owner.provider.state.unsaved, 'the edit stored');
		expect(await askForCard(worldId)).toBe(HttpStatus.noContent);
		await waitFor(() => toldOf(worldId) === 1, 'Postgres told of the edit');
	});

	it('is taken from no one without the secret, nor without a token', async () => {
		const { worldId } = world('owner');
		expect(await askForCard(worldId, 'guessed')).toBe(HttpStatus.notFound);
		expect(await askForCard(worldId, REFRESH_SECRET, {})).toBe(HttpStatus.unprocessable);
	});
});

async function refresh(worldId: string, secret = REFRESH_SECRET): Promise<number> {
	return tellRoom(worldId, 'refresh', secret);
}

async function tellRoom(
	worldId: string,
	what: 'refresh' | 'purge',
	secret = REFRESH_SECRET,
): Promise<number> {
	const response = await fetch(new URL(`${roomPath(worldId)}/${what}`, baseUrl), {
		method: 'POST',
		headers: { [REFRESH_SECRET_HEADER]: secret },
	});
	return response.status;
}
