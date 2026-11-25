// World lifecycle for guests: documents live in IndexedDB (y-indexeddb), names in the list.
import {
	createSession,
	createWorldDoc,
	exportWorldFile,
	importWorldFile,
	migrate,
	readMeta,
	type Session,
	WORLD_FILE_EXTENSION,
	type WorldInit,
	type WorldMeta,
} from '@map/doc';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import { WORLD_FRAME, WORLD_HEIGHT_M, WORLD_WIDTH_M } from '../editor/config';
import {
	indexedDbFoldStore,
	indexedDbPreviewStore,
	indexedDbSceneStore,
} from '../editor/snapshot-store';
import { addWorld, findWorld, removeWorld, updateWorld, type WorldSummary } from './world-list';

export const DEFAULT_WORLD_NAME = 'Untitled world';
const DOC_PREFIX = 'mapkiln:world:';
const GUEST_ID_KEY = 'mapkiln:guest-id';
const ENGINE_VERSION = 1;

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

async function register(doc: Y.Doc, name: string): Promise<string> {
	const id = crypto.randomUUID();
	const persistence = persist(id, doc);
	await persistence.whenSynced;
	await persistence.destroy();
	const now = Date.now();
	await addWorld({ id, name, createdAt: now, updatedAt: now });
	return id;
}

export async function createWorld(name = DEFAULT_WORLD_NAME): Promise<string> {
	return register(createWorldDoc(newWorldInit()), name);
}

export async function openWorld(id: string): Promise<OpenWorld> {
	const summary = await findWorld(id);
	if (!summary) throw new WorldNotFoundError(`No world ${id} in this browser`);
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

export async function renameWorld(id: string, name: string): Promise<void> {
	await updateWorld(id, { name: name.trim() || DEFAULT_WORLD_NAME });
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

/** Downloads a `.world` file of the given world. */
export async function exportWorld(id: string): Promise<void> {
	const world = await openWorld(id);
	try {
		const bytes = exportWorldFile(world.doc, world.summary.name, Date.now());
		const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/zip' }));
		const link = document.createElement('a');
		link.href = url;
		link.download = safeFileName(world.summary.name);
		link.click();
		URL.revokeObjectURL(url);
	} finally {
		await world.close();
	}
	await updateWorld(id, { backedUpAt: Date.now() });
}

/** Imports a `.world` file as a new world (a copy, never overwriting an existing one). */
export async function importWorld(file: File): Promise<string> {
	const { header, doc } = importWorldFile(new Uint8Array(await file.arrayBuffer()));
	migrate(doc);
	readMeta(doc);
	return register(doc, header.name);
}
