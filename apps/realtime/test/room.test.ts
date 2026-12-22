import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHEMA_VERSION } from '@map/doc';
import { BinaryKind, CloseCode, PROTOCOL_VERSION } from '@map/sync';
import * as encoding from 'lib0/encoding';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness, type TestHarness } from 'wrangler';
import * as syncProtocol from 'y-protocols/sync';
import { HttpStatus } from '../src/http';
import { type FakeSupabase, startFakeSupabase } from './fake-supabase';
import { ALLOWED_ORIGIN, type ConnectOptions, settle, TestClient, waitFor } from './test-client';

const LIMIT_BYTES = 4_000;
const STROKES = 20;
/** Enough bytes of 0xff that no varint in them ends. */
const UNREADABLE_BYTES = 16;

let supabase: FakeSupabase;
let harness: TestHarness;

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
	await harness.listen();
});

afterAll(async () => {
	await harness?.close();
	await supabase?.close();
});

const fetchWorker: Parameters<typeof TestClient.connect>[0] = (url, init) =>
	harness.getWorker().fetch(url, init);

/** A world with fresh ids and a member in each given role. */
function world(...roles: ('owner' | 'editor' | 'viewer')[]) {
	const worldId = randomUUID();
	const users = roles.map((role) => {
		const userId = randomUUID();
		supabase.setRole(worldId, userId, role);
		return userId;
	});
	return { worldId, users };
}

async function join(worldId: string, userId: string, options: Partial<ConnectOptions> = {}) {
	const client = await TestClient.connect(fetchWorker, worldId, {
		token: await supabase.token(userId),
		...options,
	});
	await waitFor(() => client.welcomed || client.closed !== undefined, 'a welcome or a close');
	return client;
}

/** A binary frame of the given kind, its body written by `write`. */
function frame(kind: number, write: (message: encoding.Encoder) => void): Uint8Array<ArrayBuffer> {
	const message = encoding.createEncoder();
	encoding.writeVarUint(message, kind);
	write(message);
	return encoding.toUint8Array(message);
}

describe('routing', () => {
	it('answers only a world path with a WebSocket upgrade from an allowed origin', async () => {
		const id = randomUUID();
		const upgrade = { upgrade: 'websocket', origin: ALLOWED_ORIGIN };
		expect(
			(await fetchWorker('http://realtime.test/world/not-an-id', { headers: upgrade })).status,
		).toBe(HttpStatus.notFound);
		expect((await fetchWorker(`http://realtime.test/world/${id}`, {})).status).toBe(
			HttpStatus.upgradeRequired,
		);
		const foreign = await fetchWorker(`http://realtime.test/world/${id}`, {
			headers: { ...upgrade, origin: 'https://evil.example' },
		});
		expect(foreign.status).toBe(HttpStatus.forbidden);
	});
});

describe('the handshake', () => {
	it('turns away a socket whose first message is not a hello, before any sync', async () => {
		const { worldId, users } = world('owner');
		const client = await join(worldId, users[0] as string, {
			firstMessage: new Uint8Array([0, 0]),
		});
		await waitFor(() => client.closed !== undefined, 'the close');
		expect(client.closed?.code).toBe(CloseCode.badRequest);
		expect(client.messages).toEqual([]);
	});

	it('asks an older app to update and tells a newer one the server is behind', async () => {
		const { worldId, users } = world('owner');
		const owner = users[0] as string;
		const old = await join(worldId, owner, { schema: SCHEMA_VERSION - 1 });
		const otherProtocol = await join(worldId, owner, { protocol: PROTOCOL_VERSION + 1 });
		const newer = await join(worldId, owner, { schema: SCHEMA_VERSION + 1 });
		await waitFor(
			() => [old, otherProtocol, newer].every((client) => client.closed),
			'three closes',
		);
		expect(old.messages).toEqual([{ type: 'refused', reason: 'update-app' }]);
		expect(old.closed?.code).toBe(CloseCode.updateApp);
		expect(otherProtocol.closed?.code).toBe(CloseCode.updateApp);
		expect(newer.messages).toEqual([{ type: 'refused', reason: 'server-behind' }]);
		expect(newer.closed?.code).toBe(CloseCode.serverBehind);
	});

	it('refuses tokens that are expired or signed by another key', async () => {
		const { worldId, users } = world('owner');
		const owner = users[0] as string;
		for (const token of [
			await supabase.token(owner, { expired: true }),
			await supabase.token(owner, { foreign: true }),
		]) {
			const client = await join(worldId, owner, { token });
			await waitFor(() => client.closed !== undefined, 'the close');
			expect(client.messages).toEqual([{ type: 'refused', reason: 'unauthorized' }]);
			expect(client.closed?.code).toBe(CloseCode.unauthorized);
		}
	});

	it('refuses someone with no role in the world', async () => {
		const { worldId } = world('owner');
		const client = await join(worldId, randomUUID());
		await waitFor(() => client.closed !== undefined, 'the close');
		expect(client.messages).toEqual([{ type: 'refused', reason: 'forbidden' }]);
		expect(client.closed?.code).toBe(CloseCode.forbidden);
	});

	it('asks a socket to come back when Supabase cannot be asked, refusing no one unheard', async () => {
		const { worldId, users } = world('editor');
		supabase.failNext(1);
		const client = await join(worldId, users[0] as string);
		await waitFor(() => client.closed !== undefined, 'the close');
		expect(client.messages).toEqual([]);
		expect(client.closed?.code).toBe(CloseCode.tryAgain);
		const again = await join(worldId, users[0] as string);
		expect(again.welcomed).toBe(true);
		again.close();
	});

	it('welcomes a member with their role, the schema and the size limit', async () => {
		const { worldId, users } = world('editor');
		const client = await join(worldId, users[0] as string);
		expect(client.messages[0]).toEqual({
			type: 'welcome',
			role: 'editor',
			schema: SCHEMA_VERSION,
			docBytes: 0,
			limitBytes: LIMIT_BYTES,
		});
		client.close();
	});
});

describe('editing together', () => {
	it('brings two editors to the same document, edits made before joining included', async () => {
		const { worldId, users } = world('owner', 'editor');
		const owner = await join(worldId, users[0] as string);
		owner.map().set('coast', 'drawn');
		const editor = await TestClient.connect(fetchWorker, worldId, {
			token: await supabase.token(users[1] as string),
		});
		editor.map().set('forest', 'painted offline');
		await waitFor(
			() => owner.map().get('forest') !== undefined && editor.map().get('coast') !== undefined,
			'both edits on both sides',
		);
		editor.map().set('river', 'named');
		await waitFor(() => owner.map().get('river') === 'named', 'a live edit');
		expect(owner.map().toJSON()).toEqual(editor.map().toJSON());
		owner.close();
		editor.close();
	});

	it('shows a viewer every edit, keeps none of theirs and tells them once', async () => {
		const { worldId, users } = world('owner', 'viewer');
		const owner = await join(worldId, users[0] as string);
		const viewer = await join(worldId, users[1] as string);
		owner.map().set('coast', 'drawn');
		await waitFor(() => viewer.map().get('coast') === 'drawn', 'the owner’s edit');
		viewer.map().set('graffiti', 'one');
		viewer.map().set('graffiti', 'two');
		await waitFor(
			() => viewer.messages.some((message) => message.type === 'rejected'),
			'the rejection',
		);
		await settle();
		expect(owner.map().get('graffiti')).toBeUndefined();
		expect(viewer.messages.filter((message) => message.type === 'rejected')).toEqual([
			{ type: 'rejected', reason: 'read-only' },
		]);
		const late = await join(worldId, users[0] as string);
		await waitFor(() => late.map().get('coast') === 'drawn', 'the stored document');
		expect(late.map().get('graffiti')).toBeUndefined();
		for (const client of [owner, viewer, late]) client.close();
	});

	it('does not reject a viewer who connects with a saved copy of a world with deletions', async () => {
		const { worldId, users } = world('owner', 'viewer');
		const owner = await join(worldId, users[0] as string);
		const viewer = await join(worldId, users[1] as string);
		owner.map().set('coast', 'drawn');
		owner.map().set('coast', 'redrawn');
		await waitFor(() => viewer.map().get('coast') === 'redrawn', 'the owner’s edits');
		viewer.resendState();
		await waitFor(
			() => viewer.messages.filter(({ type }) => type === 'stored').length === 2,
			'the copy answered',
		);
		expect(viewer.messages.some(({ type }) => type === 'rejected')).toBe(false);
		owner.close();
		viewer.close();
	});

	it('keeps nothing that would take the world past its size limit, and says so once', async () => {
		const { worldId, users } = world('owner', 'editor');
		const owner = await join(worldId, users[0] as string);
		const editor = await join(worldId, users[1] as string);
		owner.map().set('big', 'x'.repeat(LIMIT_BYTES));
		await waitFor(
			() => owner.messages.some((message) => message.type === 'rejected'),
			'the rejection',
		);
		owner.map().set('after', 'builds on the refused edit');
		editor.map().set('small', 'fits');
		await waitFor(() => owner.map().get('small') === 'fits', 'another editor’s edit');
		await settle();
		expect(editor.map().get('big')).toBeUndefined();
		expect(editor.map().get('after')).toBeUndefined();
		expect(owner.messages.filter((message) => message.type === 'rejected')).toEqual([
			{ type: 'rejected', reason: 'too-large' },
		]);
		owner.close();
		editor.close();
	});
});

describe('presence', () => {
	it('shows each person to the others and takes them away when they leave', async () => {
		const { worldId, users } = world('owner', 'editor');
		const owner = await join(worldId, users[0] as string);
		const editor = await join(worldId, users[1] as string);
		owner.awareness.setLocalState({ user: { id: users[0], name: 'Owner' }, pointer: [1, 2] });
		await waitFor(
			() => editor.awareness.getStates().has(owner.doc.clientID),
			'the owner’s presence',
		);
		const late = await join(worldId, users[1] as string);
		await waitFor(() => late.awareness.getStates().has(owner.doc.clientID), 'presence on joining');
		owner.close();
		await waitFor(() => !editor.awareness.getStates().has(owner.doc.clientID), 'the owner gone');
		editor.close();
		late.close();
	});

	it('closes a socket that sends a frame it cannot read, and goes on serving the others', async () => {
		const { worldId, users } = world('owner', 'editor');
		const owner = await join(worldId, users[0] as string);
		const unreadable = [
			frame(BinaryKind.sync, (message) => {
				encoding.writeVarUint(message, syncProtocol.messageYjsUpdate);
				encoding.writeVarUint8Array(message, new Uint8Array(UNREADABLE_BYTES).fill(0xff));
			}),
			frame(BinaryKind.awareness, (message) => {
				const update = encoding.createEncoder();
				encoding.writeVarUint(update, 1);
				encoding.writeVarUint(update, 1);
				encoding.writeVarUint(update, 1);
				encoding.writeVarString(update, '{not json');
				encoding.writeVarUint8Array(message, encoding.toUint8Array(update));
			}),
		];
		for (const bytes of unreadable) {
			const sender = await join(worldId, users[1] as string);
			sender.sendRaw(bytes);
			await waitFor(() => sender.closed !== undefined, 'the unreadable frame’s sender closed');
			expect(sender.closed?.code).toBe(CloseCode.badRequest);
		}
		owner.map().set('coast', 'drawn after');
		const late = await join(worldId, users[1] as string);
		await waitFor(() => late.map().get('coast') === 'drawn after', 'the room still serving');
		owner.close();
		late.close();
	});

	it('shows no one a presence that names another account than the one it comes from', async () => {
		const { worldId, users } = world('owner', 'editor');
		const [ownerId, editorId] = users as [string, string];
		const owner = await join(worldId, ownerId);
		const editor = await join(worldId, editorId);
		const seen: (string | undefined)[] = [];
		owner.awareness.on('update', () => {
			seen.push(owner.awareness.getStates().get(editor.doc.clientID)?.user?.id);
		});
		editor.awareness.setLocalState({ user: { id: ownerId, name: 'Owner' } });
		editor.awareness.setLocalState({ user: { id: editorId, name: 'Editor' } });
		await waitFor(() => seen.includes(editorId), 'the editor’s own presence');
		expect(seen).not.toContain(ownerId);
		owner.close();
		editor.close();
	});
});

describe('keeping the document', () => {
	it('gives back the document after the room is restarted', async () => {
		const { worldId, users } = world('owner');
		const owner = await join(worldId, users[0] as string);
		for (let i = 0; i < STROKES; i += 1) owner.map().set(`stroke-${i}`, i);
		await settle();
		owner.close();
		await harness.update(harnessOptions());
		const back = await join(worldId, users[0] as string);
		await waitFor(() => back.map().size === STROKES, 'the stored strokes');
		expect(back.map().get(`stroke-${STROKES - 1}`)).toBe(STROKES - 1);
		back.close();
	});
});
