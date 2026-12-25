// World lifecycle. A guest's worlds live in IndexedDB (y-indexeddb), their names in the list. A
// cloud world's name and roles live in Postgres and its content in its room, with a copy of the
// document kept in IndexedDB so it opens at once and is edited offline.
import {
	createSession,
	createWorldDoc,
	exportWorldFile,
	importWorldFile,
	migrate,
	paintStrokes,
	readMeta,
	SCHEMA_VERSION,
	type Session,
	schemaVersionOf,
	WORLD_FILE_EXTENSION,
	type WorldInit,
	type WorldMeta,
} from '@map/doc';
import { DEFAULT_STYLE } from '@map/packs';
import { SITE } from '@map/shared';
import type { Refusal, Role, RoomState } from '@map/sync';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import { WORLD_NAME_MAX_LENGTH } from '../account/limits';
import type { Account } from '../account/session.svelte';
import { shownName } from '../account/shown-name';
import { downloadBlob, fileNameOf } from '../download';
import { WORLD_FRAME, WORLD_HEIGHT_M, WORLD_WIDTH_M } from '../editor/config';
import {
	indexedDbFoldStore,
	indexedDbPreviewStore,
	indexedDbSceneStore,
} from '../editor/snapshot-store';
import { RELOAD_TO_UPDATE } from '../failures';
import { RoomConnection } from '../sync/room-connection.svelte';
import {
	accessToken,
	type CloudContext,
	type CloudWorld,
	cloudContext,
	createCloudWorld,
	findCloudWorld,
	publicWorld,
	renameCloudWorld,
	signedIn,
} from './cloud';
import { forgetKeptWorld, keptWorld } from './kept-worlds';
import { holdOpen } from './open-lock';
import { offersStarter, starterStrokes } from './starter';
import { forgetStored, unsentTracker } from './unsent';
import { addWorld, findWorld, removeWorld, updateWorld, type WorldSummary } from './world-list';

export const DEFAULT_WORLD_NAME = 'Untitled world';
/** Where a world's document is kept in IndexedDB, a guest's or the copy of a cloud world. */
export const DOC_PREFIX = 'mapkiln:world:';
const GUEST_ID_KEY = 'mapkiln:guest-id';
const ENGINE_VERSION = 1;
/** The author a visitor by public link would sign edits with; they make none (the room keeps none). */
const VISITOR_ID = 'visitor';

/** The content packs a new world names. */
export const NEW_WORLD_PACKS = ['builtin:fantasy'];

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
	packs: NEW_WORLD_PACKS,
	defaultStyle: DEFAULT_STYLE.id,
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
/**
 * The app and the room are a version apart (PLAN D42): the app too old for the world, or the
 * server not yet as new as the app. The message says what to do.
 */
export class VersionMismatchError extends Error {}

/** What opening a world comes to when its room turns the app away. */
export function refusedError(id: string, refusal: Refusal | undefined): Error {
	if (refusal === 'update-app') return new VersionMismatchError(RELOAD_TO_UPDATE);
	if (refusal === 'server-behind') {
		return new VersionMismatchError(`${SITE.name} is being updated. Try again in a minute.`);
	}
	return new WorldNotFoundError(`World ${id} refused: ${refusal}`);
}

/**
 * A world's name as Postgres holds one (`world_name`): trimmed, no longer than its limit counted
 * in characters, and never empty. A guest's worlds are named the same way, so claiming one never
 * fails on its name.
 */
export function fitWorldName(name: string): string {
	return [...name.trim()].slice(0, WORLD_NAME_MAX_LENGTH).join('').trim() || DEFAULT_WORLD_NAME;
}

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
	/** The person's role in a cloud world as Postgres listed it when it opened; the room's word, once it has one, is newer. */
	role?: Role;
	/**
	 * Opened to view by someone who need not be in it: by its public link (PLAN D41), or from the
	 * gallery at its own address (D86).
	 */
	byPublicLink?: true;
	/** Resolves once every change made so far is committed to IndexedDB. */
	flush: () => Promise<void>;
	close: () => Promise<void>;
}

/** y-indexeddb's object store for document updates. */
const UPDATES_STORE = 'updates';

/** A write to this browser failed: what it held is not kept here. */
export class NotKeptHereError extends Error {}

/**
 * The first write each persistence lost. y-indexeddb writes each update without waiting on it,
 * and keeps only what follows it, so once one is lost the copy here stays short of the world.
 */
const lostWrites = new WeakMap<IndexeddbPersistence, NotKeptHereError>();

/**
 * IndexedDB runs transactions on the same store in the order they were created. y-indexeddb
 * starts its write when the document changes, so a read-only transaction started afterwards
 * completes only once that write has committed, or has failed.
 */
function flushPersistence(persistence: IndexeddbPersistence): Promise<void> {
	const db = persistence.db;
	if (!db) return Promise.resolve();
	return new Promise((resolve, reject) => {
		const transaction = db.transaction([UPDATES_STORE], 'readonly');
		transaction.oncomplete = () => {
			const lost = lostWrites.get(persistence);
			if (lost) reject(lost);
			else resolve();
		};
		transaction.onerror = () => reject(transaction.error);
		transaction.objectStore(UPDATES_STORE).count();
	});
}

function persist(id: string, doc: Y.Doc): IndexeddbPersistence {
	const persistence = new IndexeddbPersistence(`${DOC_PREFIX}${id}`, doc);
	// A failed request and an aborted transaction both reach the database they belong to.
	void persistence.whenSynced.then(() => {
		const lost = (event: Event) => {
			if (lostWrites.has(persistence)) return;
			const cause = (event.target as IDBRequest | IDBTransaction | null)?.error;
			lostWrites.set(
				persistence,
				new NotKeptHereError('A write to this browser failed', { cause }),
			);
		};
		persistence.db?.addEventListener('error', lost);
		persistence.db?.addEventListener('abort', lost);
	});
	return persistence;
}

interface OpenCopy {
	doc: Y.Doc;
	persistence: IndexeddbPersistence;
	/** Stops storing the document and lets go of the world. */
	close: () => Promise<void>;
}

/** Opens this browser's copy of a world, held as open so that signing out in another tab leaves it be. */
async function openCopy(id: string): Promise<OpenCopy> {
	const letGo = await holdOpen(id);
	const doc = new Y.Doc();
	const persistence = persist(id, doc);
	await persistence.whenSynced;
	return {
		doc,
		persistence,
		close: async () => {
			await persistence.destroy();
			doc.destroy();
			letGo();
		},
	};
}

/**
 * Keeps a new document as a world, and gives its id: a cloud world for someone signed in,
 * registered before anything is written here, else a guest's world in this browser's list.
 */
export async function registerWorld(doc: Y.Doc, givenName: string): Promise<string> {
	const id = crypto.randomUUID();
	const name = fitWorldName(givenName);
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

/** What a new world begins with (PLAN D94): nothing painted, or a starter continent. */
export type WorldStart = 'blank' | 'starter';

/** Whether new worlds may begin with a starter continent: their content pack names the classes for one. */
export const STARTER_OFFERED = offersStarter(NEW_WORLD_PACKS);

/**
 * Paints a starter continent into a new world's document, from the world's own seed, as strokes
 * like any others. They are there before anyone opens the world, so no session has them to undo.
 */
export function paintStarter(doc: Y.Doc, author: string, now: number): void {
	const session = createSession(doc, author);
	paintStrokes(session, starterStrokes(doc, now));
	session.undo.destroy();
}

export async function createWorld(
	name = DEFAULT_WORLD_NAME,
	start: WorldStart = 'blank',
): Promise<string> {
	const doc = createWorldDoc(newWorldInit());
	if (start === 'starter') {
		const signedInTo = await signedIn();
		paintStarter(doc, signedInTo?.account.id ?? guestId(), Date.now());
	}
	return registerWorld(doc, name);
}

/**
 * Opens a guest's world kept in this browser, or else a cloud world of whoever is signed in; or,
 * given a public link's token, the world that link opens, to view (PLAN D41).
 */
export async function openWorld(id: string, publicToken?: string): Promise<OpenWorld> {
	if (publicToken) return openPublicWorld(id, publicToken);
	const summary = await findWorld(id);
	if (summary) return openGuestWorld(id, summary);
	const membership = lastKnown(id) ?? (await askedFor(id));
	if (!membership) throw new WorldNotFoundError(`No world ${id} here`);
	return openCloudWorld(id, membership);
}

type Member = Pick<Account, 'id' | 'displayName'>;

/** Someone in a cloud world, with what Postgres says of the world for them. */
interface Membership {
	cloud: CloudContext;
	member: Member;
	found: CloudWorld;
}

/** Who is signed in or, while the session is still being read, who last was in this browser. */
const lastSeen = ({ accounts }: CloudContext): Member | undefined =>
	accounts.account ?? accounts.remembered;

/**
 * A cloud world as this browser last knew it, for the account last seen signed in here: so it
 * opens from the copy kept here while the session is still being read, and where Postgres cannot
 * be reached. Its room says who may be in it, as it does of a world already open.
 */
function lastKnown(id: string): Membership | undefined {
	const cloud = cloudContext();
	const member = cloud && lastSeen(cloud);
	const found = member && keptWorld(member.id, id);
	return cloud && member && found ? { cloud, member, found } : undefined;
}

/** A cloud world as Postgres has it for whoever is signed in, asked for while the session is still being read. */
async function askedFor(id: string): Promise<Membership | undefined> {
	const cloud = cloudContext();
	const early =
		cloud && lastSeen(cloud)
			? findCloudWorld(cloud.client, id).then(
					(found) => ({ found }),
					() => undefined,
				)
			: undefined;
	const signedInTo = await signedIn();
	if (!signedInTo) return undefined;
	const { found } = (await early) ?? { found: await findCloudWorld(signedInTo.cloud.client, id) };
	return found && { cloud: signedInTo.cloud, member: signedInTo.account, found };
}

async function openGuestWorld(id: string, summary: WorldSummary): Promise<OpenWorld> {
	const { doc, persistence, close } = await openCopy(id);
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
			await close();
		},
	};
}

/** A member's connection to a cloud world's room, for the document open here. */
function memberRoom(id: string, doc: Y.Doc, cloud: CloudContext, member: Member): RoomConnection {
	const trackUnsent = unsentTracker(id);
	return new RoomConnection({
		realtimeUrl: cloud.realtimeUrl,
		worldId: id,
		doc,
		schema: SCHEMA_VERSION,
		token: () => accessToken(cloud.client),
		user: { id: member.id, name: shownName(member) },
		onState: (state) => {
			trackUnsent(state);
			if (state.refusal === 'forbidden') forgetKeptWorld(member.id, id);
		},
	});
}

/**
 * A guest's world open here, once signing in has moved it to the account (PLAN D99): the same
 * document and session, connected to the room it now has, so what is open goes on as the cloud
 * world it has become. Nothing while it is still a guest's, or is no world of whoever is signed in.
 */
export async function claimedWorld(open: OpenWorld): Promise<OpenWorld | undefined> {
	if (open.room || open.byPublicLink) return undefined;
	const { id } = open.summary;
	if (await findWorld(id)) return undefined;
	const signedInTo = await signedIn();
	const found = signedInTo && (await findCloudWorld(signedInTo.cloud.client, id));
	if (!signedInTo || !found) return undefined;
	const room = memberRoom(id, open.doc, signedInTo.cloud, signedInTo.account);
	return {
		...open,
		summary: { id, name: found.name, createdAt: found.createdAt, updatedAt: found.updatedAt },
		room,
		role: found.role,
		close: async () => {
			room.destroy();
			await open.close();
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
	{ cloud, member, found }: Membership,
): Promise<OpenWorld> {
	const { doc, persistence, close } = await openCopy(id);
	const room = memberRoom(id, doc, cloud, member);
	if ((schemaVersionOf(doc) ?? 0) < SCHEMA_VERSION) {
		const state = await roomSynced(room);
		if (!state || state.connection === 'refused') {
			room.destroy();
			await close();
			throw state
				? refusedError(id, state.refusal)
				: new Error(`The room of world ${id} did not answer`);
		}
	}
	const meta = readMeta(doc);
	const session = createSession(doc, member.id);
	return {
		summary: { id, name: found.name, createdAt: found.createdAt, updatedAt: found.updatedAt },
		meta,
		doc,
		session,
		room,
		role: found.role,
		flush: () => flushPersistence(persistence),
		close: async () => {
			room.destroy();
			session.undo.destroy();
			await close();
		},
	};
}

/**
 * Opens a world from the gallery, at its own address, for anyone not in it (PLAN D86): a listed
 * world's id opens it as a public link's token does.
 */
export function openListedWorld(id: string): Promise<OpenWorld> {
	return openPublicWorld(id, id);
}

/**
 * Opens a world by its public link, for anyone: kept in memory only, since a visitor keeps
 * nothing of a world they were shown, and sending no presence. The room asks Postgres for itself
 * whether the link opens the world, so it is joined while the page asks for the world's name.
 */
async function openPublicWorld(id: string, publicToken: string): Promise<OpenWorld> {
	const cloud = cloudContext();
	if (!cloud) throw new WorldNotFoundError(`No world ${id} at that link`);
	const doc = new Y.Doc();
	const room = new RoomConnection({
		realtimeUrl: cloud.realtimeUrl,
		worldId: id,
		doc,
		schema: SCHEMA_VERSION,
		publicToken,
	});
	const synced = roomSynced(room);
	let found: Awaited<ReturnType<typeof publicWorld>>;
	try {
		found = await publicWorld(cloud.client, publicToken);
		if (found?.id !== id) throw new WorldNotFoundError(`No world ${id} at that link`);
		const state = await synced;
		if (!state) throw new Error(`The room of world ${id} did not answer`);
		if (state.connection === 'refused') throw refusedError(id, state.refusal);
	} catch (error) {
		room.destroy();
		doc.destroy();
		throw error;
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
	const newName = fitWorldName(name);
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
	forgetStored(id);
}

/**
 * Downloads a `.world` file of a world already open, as it stands here: a cloud world's edits
 * its room has not kept are in it too (PLAN D100).
 */
export async function downloadWorldFile(world: OpenWorld): Promise<void> {
	const bytes = exportWorldFile(world.doc, world.summary.name, Date.now());
	downloadBlob(
		new Blob([bytes as BlobPart], { type: 'application/zip' }),
		fileNameOf(world.summary.name, DEFAULT_WORLD_NAME, WORLD_FILE_EXTENSION),
	);
	await updateWorld(world.summary.id, { backedUpAt: Date.now() });
}

/** How long an export waits for a cloud world's room, so it fails where the room cannot be reached, and never hangs. */
const ROOM_WAIT_MS = 30_000;

/** The room's state once it has synced, or refused; nothing where it does not answer in time. */
export async function roomSynced(
	room: Pick<RoomConnection, 'whenSynced'>,
	waitMs = ROOM_WAIT_MS,
): Promise<RoomState | undefined> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const waited = new Promise<undefined>((resolve) => {
		timer = setTimeout(() => resolve(undefined), waitMs);
	});
	const state = await Promise.race([room.whenSynced(), waited]);
	clearTimeout(timer);
	return state;
}

/**
 * Brings an open cloud world up to what its room holds, which the copy in this browser may be
 * behind; a guest's world has no room. Throws where the room refuses or does not answer in time.
 */
export async function caughtUp(world: OpenWorld, waitMs = ROOM_WAIT_MS): Promise<void> {
	const { room } = world;
	if (!room) return;
	const state = await roomSynced(room, waitMs);
	if (!state || state.connection === 'refused') {
		throw new Error('A world could not be read from its room');
	}
}

/** Downloads a `.world` file of the given world, a cloud world as its room holds it. */
export async function exportWorld(id: string): Promise<void> {
	const world = await openWorld(id);
	try {
		await caughtUp(world);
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
	return registerWorld(doc, header.name);
}
