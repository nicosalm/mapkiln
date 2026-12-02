// World lifecycle. A guest's worlds live in IndexedDB (y-indexeddb), their names in the list. A
// cloud world's name and roles live in Postgres and its content in its room, with a copy of the
// document kept in IndexedDB so it opens at once and is edited offline.
import {
	createSession,
	createWorldDoc,
	exportWorldFile,
	importWorldFile,
	migrate,
	readMeta,
	SCHEMA_VERSION,
	type Session,
	schemaVersionOf,
	WORLD_FILE_EXTENSION,
	type WorldInit,
	type WorldMeta,
} from '@map/doc';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import type { Account } from '../account/session.svelte';
import { WORLD_FRAME, WORLD_HEIGHT_M, WORLD_WIDTH_M } from '../editor/config';
import {
	indexedDbFoldStore,
	indexedDbPreviewStore,
	indexedDbSceneStore,
} from '../editor/snapshot-store';
import { RoomConnection } from '../sync/room-connection.svelte';
import {
	accessToken,
	type CloudContext,
	cloudContext,
	createCloudWorld,
	findCloudWorld,
	publicWorld,
	renameCloudWorld,
	signedIn,
} from './cloud';
import { addWorld, findWorld, removeWorld, updateWorld, type WorldSummary } from './world-list';

export const DEFAULT_WORLD_NAME = 'Untitled world';
/** Where a world's document is kept in IndexedDB, a guest's or the copy of a cloud world. */
export const DOC_PREFIX = 'mapkiln:world:';
const GUEST_ID_KEY = 'mapkiln:guest-id';
const ENGINE_VERSION = 1;
/** The author a visitor by public link would sign edits with; they make none (the room keeps none). */
const VISITOR_ID = 'visitor';

/** A new world's settings. The seed here is a fixed one for tests: see `newWorldInit`. */
export const NEW_WORLD_INIT: WorldInit = {
	engineVersion: ENGINE_VERSION,
	seed: WORLD_FRAME.seed,
	surface: {
		kind: 'flat',
		width: Math.round(WORLD_WIDTH_M / WORLD_FRAME.quantumM),
		height: Math.round(WORLD_HEIGHT_M / WORLD_FRAME.quantumM),
		quantum: WORLD_FRAME.quantumM,
	},
	surfaceDefault: 'water',
	units: 'km',
	packs: ['builtin:fantasy'],
	defaultStyle: 'builtin:ink',
};

/**
 * A new world's settings with a seed of its own, so two worlds painted alike still differ in
 * every detail the engine adds.
 */
export function newWorldInit(): WorldInit {
	const [seed = WORLD_FRAME.seed] = crypto.getRandomValues(new Uint32Array(1));
	return { ...NEW_WORLD_INIT, seed };
}

export class WorldNotFoundError extends Error {}
/** The room turned this app away as too old for the world (PLAN D42). */
export class AppOutdatedError extends Error {}

/** A stable anonymous id for this browser, used as the author of guest edits. */
export function guestId(): string {
	try {
		const existing = localStorage.getItem(GUEST_ID_KEY);
		if (existing) return existing;
		const created = `guest_${crypto.randomUUID()}`;
		localStorage.setItem(GUEST_ID_KEY, created);
		return created;
	} catch {
		return `guest_${crypto.randomUUID()}`;
	}
}

export interface OpenWorld {
	summary: WorldSummary;
	meta: WorldMeta;
	doc: Y.Doc;
	session: Session;
	/** A cloud world's connection to its room; none for a guest's world. */
	room?: RoomConnection;
	/** Opened by its public link, by someone who need not be in it (PLAN D41). */
	byPublicLink?: true;
	/** Resolves once every change made so far is committed to IndexedDB. */
	flush: () => Promise<void>;
	close: () => Promise<void>;
}

/** y-indexeddb's object store for document updates. */
const UPDATES_STORE = 'updates';

/**
 * IndexedDB runs transactions on the same store in the order they were created. y-indexeddb
 * starts its write when the document changes, so a read-only transaction started afterwards
 * completes only once that write has committed.
 */
function flushPersistence(persistence: IndexeddbPersistence): Promise<void> {
	const db = persistence.db;
	if (!db) return Promise.resolve();
	return new Promise((resolve, reject) => {
		const transaction = db.transaction([UPDATES_STORE], 'readonly');
		transaction.oncomplete = () => resolve();
		transaction.onerror = () => reject(transaction.error);
		transaction.objectStore(UPDATES_STORE).count();
	});
}

function persist(id: string, doc: Y.Doc): IndexeddbPersistence {
	return new IndexeddbPersistence(`${DOC_PREFIX}${id}`, doc);
}

/**
 * Keeps a new document as a world: a cloud world for someone signed in, registered before
 * anything is written here, else a guest's world in this browser's list.
 */
async function register(doc: Y.Doc, name: string): Promise<string> {
	const id = crypto.randomUUID();
	const signedInTo = await signedIn();
	if (signedInTo) await createCloudWorld(signedInTo.cloud.client, id, name);
	const persistence = persist(id, doc);
	await persistence.whenSynced;
	await persistence.destroy();
	if (!signedInTo) {
		const now = Date.now();
		await addWorld({ id, name, createdAt: now, updatedAt: now });
	}
	return id;
}

export async function createWorld(name = DEFAULT_WORLD_NAME): Promise<string> {
	return register(createWorldDoc(newWorldInit()), name);
}

/**
 * Opens a guest's world kept in this browser, or else a cloud world of whoever is signed in; or,
 * given a public link's token, the world that link opens, to view (PLAN D41).
 */
export async function openWorld(id: string, publicToken?: string): Promise<OpenWorld> {
	if (publicToken) return openPublicWorld(id, publicToken);
	const summary = await findWorld(id);
	if (summary) return openGuestWorld(id, summary);
	const signedInTo = await signedIn();
	if (signedInTo) return openCloudWorld(id, signedInTo.cloud, signedInTo.account);
	throw new WorldNotFoundError(`No world ${id} in this browser`);
}

async function openGuestWorld(id: string, summary: WorldSummary): Promise<OpenWorld> {
	const doc = new Y.Doc();
	const persistence = persist(id, doc);
	await persistence.whenSynced;
	migrate(doc);
	const meta = readMeta(doc);
	const session = createSession(doc, guestId());
	const touch = () => void updateWorld(id, { updatedAt: Date.now() });
	doc.on('update', touch);
	return {
		summary,
		meta,
		doc,
		session,
		flush: () => flushPersistence(persistence),
		close: async () => {
			doc.off('update', touch);
			session.undo.destroy();
			await persistence.destroy();
			doc.destroy();
		},
	};
}

/**
 * Opens a cloud world from its copy in this browser and connects it to its room. A world never
 * opened here, or kept at an older schema than this app's, waits for the room first: the room
 * migrates a world, never a client.
 */
async function openCloudWorld(
	id: string,
	cloud: CloudContext,
	account: Account,
): Promise<OpenWorld> {
	const found = await findCloudWorld(cloud.client, id);
	if (!found) throw new WorldNotFoundError(`No world ${id} for this account`);
	const doc = new Y.Doc();
	const persistence = persist(id, doc);
	await persistence.whenSynced;
	const room = new RoomConnection({
		realtimeUrl: cloud.realtimeUrl,
		worldId: id,
		doc,
		schema: SCHEMA_VERSION,
		token: () => accessToken(cloud.client),
		user: { id: account.id, name: account.name },
	});
	if ((schemaVersionOf(doc) ?? 0) < SCHEMA_VERSION) {
		const state = await room.whenSynced();
		if (state.connection === 'refused') {
			room.destroy();
			await persistence.destroy();
			doc.destroy();
			if (state.refusal === 'update-app') throw new AppOutdatedError('Reload to update MapKiln.');
			throw new WorldNotFoundError(`World ${id} refused: ${state.refusal}`);
		}
	}
	const meta = readMeta(doc);
	const session = createSession(doc, account.id);
	return {
		summary: { id, name: found.name, createdAt: found.createdAt, updatedAt: found.updatedAt },
		meta,
		doc,
		session,
		room,
		flush: () => flushPersistence(persistence),
		close: async () => {
			room.destroy();
			session.undo.destroy();
			await persistence.destroy();
			doc.destroy();
		},
	};
}

/**
 * Opens a world by its public link, for anyone: kept in memory only, since a visitor keeps
 * nothing of a world they were shown, and sending no presence.
 */
async function openPublicWorld(id: string, publicToken: string): Promise<OpenWorld> {
	const cloud = cloudContext();
	const found = cloud && (await publicWorld(cloud.client, publicToken));
	if (!cloud || found?.id !== id) throw new WorldNotFoundError(`No world ${id} at that link`);
	const doc = new Y.Doc();
	const room = new RoomConnection({
		realtimeUrl: cloud.realtimeUrl,
		worldId: id,
		doc,
		schema: SCHEMA_VERSION,
		publicToken,
	});
	const state = await room.whenSynced();
	if (state.connection === 'refused') {
		room.destroy();
		doc.destroy();
		if (state.refusal === 'update-app') throw new AppOutdatedError('Reload to update MapKiln.');
		throw new WorldNotFoundError(`World ${id} refused its link`);
	}
	const meta = readMeta(doc);
	const session = createSession(doc, VISITOR_ID);
	const now = Date.now();
	return {
		summary: { id, name: found.name, createdAt: now, updatedAt: now },
		meta,
		doc,
		session,
		room,
		byPublicLink: true,
		flush: async () => {},
		close: async () => {
			room.destroy();
			session.undo.destroy();
			doc.destroy();
		},
	};
}

export async function renameWorld(id: string, name: string): Promise<void> {
	const newName = name.trim() || DEFAULT_WORLD_NAME;
	if (await findWorld(id)) {
		await updateWorld(id, { name: newName });
		return;
	}
	const signedInTo = await signedIn();
	if (signedInTo) await renameCloudWorld(signedInTo.cloud.client, id, newName);
}

export async function deleteWorld(id: string): Promise<void> {
	const doc = new Y.Doc();
	const persistence = persist(id, doc);
	await persistence.clearData();
	doc.destroy();
	await indexedDbFoldStore.remove(id);
	await indexedDbSceneStore.remove(id);
	await indexedDbPreviewStore.remove(id);
	await removeWorld(id);
}

function safeFileName(name: string): string {
	return `${name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || DEFAULT_WORLD_NAME}${WORLD_FILE_EXTENSION}`;
}

/**
 * Downloads a `.world` file of a world already open, as it stands here: a cloud world's edits
 * its room has not kept are in it too (PLAN D100).
 */
export async function downloadWorldFile(world: OpenWorld): Promise<void> {
	const bytes = exportWorldFile(world.doc, world.summary.name, Date.now());
	const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/zip' }));
	const link = document.createElement('a');
	link.href = url;
	link.download = safeFileName(world.summary.name);
	link.click();
	URL.revokeObjectURL(url);
	await updateWorld(world.summary.id, { backedUpAt: Date.now() });
}

/** Downloads a `.world` file of the given world. */
export async function exportWorld(id: string): Promise<void> {
	const world = await openWorld(id);
	try {
		await downloadWorldFile(world);
	} finally {
		await world.close();
	}
}

/** Imports a `.world` file as a new world (a copy, never overwriting an existing one). */
export async function importWorld(file: File): Promise<string> {
	const { header, doc } = importWorldFile(new Uint8Array(await file.arrayBuffer()));
	migrate(doc);
	readMeta(doc);
	return register(doc, header.name);
}
