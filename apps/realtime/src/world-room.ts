// One room per world (PLAN D18): the live document, who is connected and in what role, and their
// presence. Sockets use the hibernation API, so a room with only quiet tabs in it sleeps; what a
// socket needs to survive that sleep lives in its attachment, and the document is read back from
// SQLite when the room wakes.

import { DurableObject } from 'cloudflare:workers';
import { migrate, SCHEMA_VERSION, schemaVersionOf } from '@map/doc';
import {
	BinaryKind,
	CloseCode,
	canWrite,
	encodeMessage,
	type Hello,
	PROTOCOL_VERSION,
	parseHello,
	REFUSAL_CLOSE_CODES,
	type Refusal,
	type Rejection,
	type Role,
	type ServerMessage,
} from '@map/sync';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';
import { lookupRole, publicWorld, Unreachable, verifyToken, worldRoles } from './auth';
import { type AskedCard, CARD_RETRY_MS, tryCard } from './cards';
import { DocStore } from './doc-store';
import { reportFailure, reporting } from './error-reports';
import { HttpStatus } from './http';
import { stateBeforeMigrating } from './migration';
import { keepVersion, mirrorWorld, newestVersion, type RoomVersionKind } from './mirror';

/** How often the room copies a world's size and last change to Postgres (DATA_MODEL §8). */
export const MIRROR_INTERVAL_MS = 30_000;
/** How long after Postgres could not take them the room tries again, if no edit has it try sooner. */
const MIRROR_RETRY_MS = 5 * 60_000;
export const WORLD_ID_HEADER = 'x-world-id';
/** What the room keeps in storage of the versions it keeps: when it kept the last one, and whether the world has changed since. */
const VERSIONED_AT_KEY = 'versionedAt';
const CHANGED_KEY = 'changedSinceVersion';
/** What the room's one alarm is set for: whether Postgres is yet to be told of a change, and a card to draw. */
const MIRROR_DUE_KEY = 'mirrorDue';
const CARD_KEY = 'askedCard';
/** The origin of a world brought back from its newest version. */
const RECOVERY_ORIGIN = { system: 'recovery' };
/** Who a visitor by public link is, where a member's user id stands. */
const ANONYMOUS = 'anonymous';

type Attachment =
	| { state: 'pending'; worldId: string }
	| {
			state: 'joined';
			worldId: string;
			userId: string;
			role: Role;
			/** Presence client ids this socket speaks for, with the last clock seen for each. */
			presence: Record<number, number>;
			/**
			 * Why this socket's edits are no longer kept, once one has been refused. Every later
			 * edit from the same client builds on the refused one, so none could be taken in; the
			 * client is told once.
			 */
			refused?: Rejection;
			/** Someone holding the public link (PLAN D41): a viewer with no name, unseen by others. */
			publicToken?: string;
	  };

export class WorldRoom extends DurableObject<Env> {
	private doc!: Y.Doc;
	private awareness!: awarenessProtocol.Awareness;
	private readonly store: DocStore;
	private readonly handshaking = new WeakSet<WebSocket>();
	/** Whether the world has changed since the room last kept a version of it. */
	private changed = false;
	/** A world being brought back from its newest version, for the members joining meanwhile to wait on. */
	private recovering: Promise<void> | undefined;

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		this.store = new DocStore(ctx.storage.sql);
		ctx.blockConcurrencyWhile(() => reporting(env, 'opening a room', () => this.open()));
	}

	/**
	 * The document as stored, migrated, with its presence; again from nothing after a purge. A
	 * world at an older schema is kept as a version before it is migrated (DATA_MODEL §8).
	 */
	private async open(): Promise<void> {
		this.doc = new Y.Doc();
		this.awareness = new awarenessProtocol.Awareness(this.doc);
		this.awareness.setLocalState(null);
		clearInterval(this.awareness._checkInterval);
		this.store.load(this.doc);
		this.changed = this.ctx.storage.kv.get<boolean>(CHANGED_KEY) ?? false;
		this.doc.on('update', (update: Uint8Array, origin: unknown) =>
			this.onDocUpdate(update, origin),
		);
		const before = stateBeforeMigrating(this.doc);
		migrate(this.doc);
		if (before) await this.keep('migration', before.state, before.schema);
	}

	override async fetch(request: Request): Promise<Response> {
		const worldId = request.headers.get(WORLD_ID_HEADER);
		if (request.headers.get('upgrade') !== 'websocket' || !worldId) {
			return new Response('Expected a WebSocket upgrade', { status: HttpStatus.upgradeRequired });
		}
		const { 0: client, 1: server } = new WebSocketPair();
		this.ctx.acceptWebSocket(server);
		server.serializeAttachment({ state: 'pending', worldId } satisfies Attachment);
		return new Response(null, { status: HttpStatus.switchingProtocols, webSocket: client });
	}

	override webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
		return reporting(this.env, 'hearing a message', () => this.hear(ws, message));
	}

	private async hear(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
		const attachment = ws.deserializeAttachment() as Attachment;
		if (attachment.state === 'pending') {
			await this.handshake(ws, attachment, message);
			return;
		}
		if (typeof message === 'string') return;
		try {
			this.receive(ws, attachment, new Uint8Array(message));
		} catch (error) {
			// A frame the room cannot read comes from no client of this app: its socket is closed,
			// and the room goes on for everyone else.
			console.error('closing a socket that sent an unreadable frame', error);
			this.closeQuietly(ws, CloseCode.badRequest, 'Unreadable frame');
		}
	}

	override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
		const attachment = ws.deserializeAttachment() as Attachment;
		if (attachment.state === 'joined') this.dropPresence(ws, attachment);
		try {
			ws.close(code);
		} catch {
			// Already closed by the client.
		}
	}

	override async alarm(): Promise<void> {
		const card = this.ctx.storage.kv.get<AskedCard>(CARD_KEY);
		this.ctx.storage.kv.delete(CARD_KEY);
		// An alarm set before it was noted what for, with no card asked for, is for the change.
		if (this.ctx.storage.kv.get<boolean>(MIRROR_DUE_KEY) ?? !card) await this.mirror();
		if (card) await this.draw(card);
	}

	/**
	 * Writes the world's size and last change to Postgres. Only where the world has changed: a write
	 * says that it did, and has its card drawn again.
	 */
	private async mirror(): Promise<void> {
		const worldId = this.ctx.storage.kv.get<string>('worldId');
		if (!worldId) return;
		this.ctx.storage.kv.put(MIRROR_DUE_KEY, false);
		try {
			await mirrorWorld(this.env, worldId, this.store.bytes);
		} catch (error) {
			await reportFailure(this.env, error, 'mirroring a world');
			this.ctx.storage.kv.put(MIRROR_DUE_KEY, true);
			await this.ringWithin(MIRROR_RETRY_MS);
		}
	}

	/**
	 * Takes on a card that Postgres asks for, to draw once whoever brought the request has been
	 * answered. The alarm draws it: a Worker may go on for thirty seconds after its answer, which
	 * a large world can take, and an alarm for fifteen minutes.
	 */
	async askForCard(worldId: string, token: string): Promise<void> {
		this.ctx.storage.kv.put(CARD_KEY, { worldId, token, tries: 0 } satisfies AskedCard);
		await this.ringWithin(0);
	}

	private async draw(card: AskedCard): Promise<void> {
		const again = await tryCard(this.env, card);
		if (!again) return;
		// One asked for meanwhile goes first, and is of the world as it stands now.
		if (!this.ctx.storage.kv.get(CARD_KEY)) this.ctx.storage.kv.put(CARD_KEY, again);
		await this.ringWithin(CARD_RETRY_MS);
	}

	/** Has the room's alarm ring in so long, unless it is to ring sooner already. */
	private async ringWithin(ms: number): Promise<void> {
		const at = Date.now() + ms;
		const set = await this.ctx.storage.getAlarm();
		if (set === null || set > at) await this.ctx.storage.setAlarm(at);
	}

	private async handshake(ws: WebSocket, attachment: Attachment, message: string | ArrayBuffer) {
		const hello = typeof message === 'string' ? parseHello(message) : undefined;
		if (!hello || this.handshaking.has(ws)) {
			ws.close(CloseCode.badRequest, 'Expected one hello');
			return;
		}
		this.handshaking.add(ws);
		if (hello.protocol !== PROTOCOL_VERSION || hello.schema < SCHEMA_VERSION) {
			this.refuse(ws, 'update-app');
			return;
		}
		if (hello.schema > SCHEMA_VERSION) {
			this.refuse(ws, 'server-behind');
			return;
		}
		let joined: Refusal | (Attachment & { state: 'joined' });
		try {
			joined = await this.admit(attachment.worldId, hello);
		} catch (error) {
			if (!(error instanceof Unreachable)) throw error;
			this.sendBack(ws);
			return;
		}
		if (typeof joined === 'string') {
			this.refuse(ws, joined);
			return;
		}
		const { role } = joined;
		this.ctx.storage.kv.put('worldId', attachment.worldId);
		await this.recover(attachment.worldId);
		ws.serializeAttachment(joined satisfies Attachment);
		this.send(ws, {
			type: 'welcome',
			role,
			schema: SCHEMA_VERSION,
			docBytes: this.store.bytes,
			limitBytes: this.env.DOC_LIMIT_BYTES,
		});
		const sync = encoding.createEncoder();
		encoding.writeVarUint(sync, BinaryKind.sync);
		syncProtocol.writeSyncStep1(sync, this.doc);
		ws.send(encoding.toUint8Array(sync));
		const others = [...this.awareness.getStates().keys()];
		if (others.length > 0 && !joined.publicToken) {
			ws.send(awarenessMessage(awarenessProtocol.encodeAwarenessUpdate(this.awareness, others)));
		}
	}

	/**
	 * Who a hello lets in and as what, or why not: a visitor by the world's public link (PLAN
	 * D41), or a member by their token, their role read with it.
	 */
	private async admit(
		worldId: string,
		hello: Hello,
	): Promise<Refusal | (Attachment & { state: 'joined' })> {
		const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = this.env;
		if (hello.publicToken !== undefined) {
			const opens = await publicWorld(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, hello.publicToken);
			if (opens !== worldId) return 'forbidden';
			return {
				state: 'joined',
				worldId,
				userId: ANONYMOUS,
				role: 'viewer',
				presence: {},
				publicToken: hello.publicToken,
			};
		}
		const token = hello.token ?? '';
		const userId = await verifyToken(SUPABASE_URL, token);
		if (!userId) return 'unauthorized';
		const role = await lookupRole(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, token, worldId, userId);
		if (!role) return 'forbidden';
		return { state: 'joined', worldId, userId, role, presence: {} };
	}

	/**
	 * Asks Postgres again who may be here, after a change to the world's sharing: someone removed
	 * is turned away, someone whose role changed is told, and a visitor whose public link no longer
	 * opens the world is turned away (PLAN D15, D41). Where Postgres cannot be asked, no one stays
	 * on the strength of what was true before: everyone comes in again through the handshake.
	 */
	async refresh(): Promise<void> {
		const worldId = this.ctx.storage.kv.get<string>('worldId');
		const sockets = this.ctx.getWebSockets();
		if (!worldId || sockets.length === 0) return;
		try {
			await this.readmit(worldId, sockets);
		} catch (error) {
			if (!(error instanceof Unreachable)) throw error;
			for (const ws of sockets) this.sendBack(ws);
		}
	}

	private async readmit(worldId: string, sockets: WebSocket[]): Promise<void> {
		const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY } = this.env;
		const roles = await worldRoles(SUPABASE_URL, SUPABASE_SECRET_KEY, worldId);
		const links = new Map<string, string | undefined>();
		for (const ws of sockets) {
			const attachment = ws.deserializeAttachment() as Attachment;
			if (attachment.state !== 'joined') continue;
			if (attachment.publicToken !== undefined) {
				const token = attachment.publicToken;
				if (!links.has(token))
					links.set(token, await publicWorld(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, token));
				if (links.get(token) !== worldId) this.refuse(ws, 'forbidden');
				continue;
			}
			const role = roles.get(attachment.userId);
			if (!role) {
				this.refuse(ws, 'forbidden');
			} else if (role !== attachment.role) {
				const stillRefused =
					attachment.refused === 'read-only' && canWrite(role) ? undefined : attachment.refused;
				ws.serializeAttachment({ ...attachment, role, refused: stillRefused } satisfies Attachment);
				this.send(ws, { type: 'role', role });
			}
		}
	}

	/**
	 * Empties the room for good, once its world is deleted (PLAN D38): everyone connected is turned
	 * away and everything stored goes. The room starts empty if it is ever opened again, and no
	 * one has a role in a world that is gone.
	 */
	async purge(): Promise<void> {
		for (const ws of this.ctx.getWebSockets()) this.refuse(ws, 'forbidden');
		await this.ctx.storage.deleteAlarm();
		await this.ctx.storage.deleteAll();
		this.store.reset();
		// Nothing of the deleted world stays in memory either, for whoever might open this id next.
		this.awareness.destroy();
		this.doc.destroy();
		await this.open();
	}

	private refuse(ws: WebSocket, reason: Refusal) {
		this.send(ws, { type: 'refused', reason });
		ws.close(REFUSAL_CLOSE_CODES[reason], reason);
	}

	/** Closes a socket for its client to connect again, which asks afresh who it is. */
	private sendBack(ws: WebSocket) {
		this.closeQuietly(ws, CloseCode.tryAgain, 'Try again');
	}

	private closeQuietly(ws: WebSocket, code: number, reason: string) {
		try {
			ws.close(code, reason);
		} catch {
			// Already closed, by a refusal or by the client.
		}
	}

	private receive(ws: WebSocket, attachment: Attachment & { state: 'joined' }, data: Uint8Array) {
		const decoder = decoding.createDecoder(data);
		const kind = decoding.readVarUint(decoder);
		if (kind === BinaryKind.sync) {
			const step = decoding.readVarUint(decoder);
			if (step === syncProtocol.messageYjsSyncStep1) {
				const reply = encoding.createEncoder();
				encoding.writeVarUint(reply, BinaryKind.sync);
				syncProtocol.readSyncStep1(decoder, reply, this.doc);
				ws.send(encoding.toUint8Array(reply));
			} else {
				const catchingUp = step === syncProtocol.messageYjsSyncStep2;
				this.receiveUpdate(ws, attachment, decoding.readVarUint8Array(decoder), catchingUp);
			}
		} else if (kind === BinaryKind.awareness) {
			this.receivePresence(ws, attachment, decoding.readVarUint8Array(decoder));
		}
	}

	private receiveUpdate(
		ws: WebSocket,
		attachment: Attachment & { state: 'joined' },
		update: Uint8Array,
		catchingUp: boolean,
	) {
		if (attachment.refused) return;
		// Catching up sends every deletion the client knows of, so it is seldom empty though it holds no edit.
		if (isEmptyUpdate(update) || (catchingUp && this.holds(update))) {
			this.send(ws, { type: 'stored' });
		} else if (!canWrite(attachment.role)) {
			this.reject(ws, attachment, 'read-only');
		} else if (this.store.bytes + update.byteLength > this.env.DOC_LIMIT_BYTES) {
			this.reject(ws, attachment, 'too-large');
		} else {
			this.keepBefore(attachment.userId);
			// Applying stores the update (onDocUpdate) before the client is told it is kept.
			Y.applyUpdate(this.doc, update, ws);
			this.send(ws, { type: 'stored' });
		}
	}

	/** Whether the room has all of an update already. It reads the whole document, so it is not for every edit. */
	private holds(update: Uint8Array): boolean {
		return Y.snapshotContainsUpdate(Y.snapshot(this.doc), update);
	}

	private reject(ws: WebSocket, attachment: Attachment & { state: 'joined' }, reason: Rejection) {
		ws.serializeAttachment({ ...attachment, refused: reason } satisfies Attachment);
		this.send(ws, { type: 'rejected', reason });
	}

	/**
	 * A room that holds no world, where its world is not new, has lost what it stored: the world
	 * is brought back from the newest version kept of it (DATA_MODEL §8) before anyone joins.
	 */
	private recover(worldId: string): Promise<void> {
		if (schemaVersionOf(this.doc) !== undefined) return Promise.resolve();
		this.recovering ??= newestVersion(this.env, worldId)
			.then((state) => {
				if (!state || schemaVersionOf(this.doc) !== undefined) return;
				Y.applyUpdate(this.doc, state, RECOVERY_ORIGIN);
				migrate(this.doc);
			})
			.catch((error: unknown) => {
				console.error('bringing a world back failed', worldId, error);
				return reportFailure(this.env, error, 'bringing a world back');
			})
			.finally(() => {
				this.recovering = undefined;
			});
		return this.recovering;
	}

	/**
	 * Keeps the world as it stood before a member's first edit of a day, where it has changed
	 * since the last version: a version for each day each person edits it, named for them
	 * (DATA_MODEL §8, PLAN D151). Whoever owns the world can so restore it to just before anyone
	 * else's edits.
	 */
	private keepBefore(userId: string): void {
		if (!this.changed) return;
		const { kv } = this.ctx.storage;
		const now = Date.now();
		const key = `${VERSIONED_AT_KEY}:${userId}`;
		if (now - (kv.get<number>(key) ?? 0) < this.env.VERSION_EVERY_MS) return;
		kv.put(key, now);
		this.changed = false;
		kv.put(CHANGED_KEY, false);
		const state = Y.encodeStateAsUpdate(this.doc);
		this.ctx.waitUntil(this.keep('daily', state, SCHEMA_VERSION, userId));
	}

	/** Keeps a version of the world the room holds; a version that cannot be kept is told to the log, never to the room. */
	private async keep(
		kind: RoomVersionKind,
		state: Uint8Array,
		schemaVersion: number,
		before?: string,
	) {
		const worldId = this.ctx.storage.kv.get<string>('worldId');
		if (!worldId) return;
		try {
			await keepVersion(this.env, worldId, kind, state, schemaVersion, before);
		} catch (error) {
			console.error('keeping a version failed', worldId, kind, error);
			await reportFailure(this.env, error, 'keeping a version');
		}
	}

	private onDocUpdate(update: Uint8Array, origin: unknown) {
		if (!this.changed) {
			this.changed = true;
			this.ctx.storage.kv.put(CHANGED_KEY, true);
		}
		if (this.store.append(update)) this.store.merge(this.doc);
		const message = encoding.createEncoder();
		encoding.writeVarUint(message, BinaryKind.sync);
		syncProtocol.writeUpdate(message, update);
		this.broadcast(encoding.toUint8Array(message), origin, false, this.memberBehind(origin));
		void this.scheduleMirror();
	}

	/** The account whose socket an update came in by; none for what the room wrote itself, or a visitor's. */
	private memberBehind(origin: unknown): string | undefined {
		const socket = this.ctx.getWebSockets().find((each) => each === origin);
		const attachment = socket?.deserializeAttachment() as Attachment | undefined;
		return attachment?.state === 'joined' && !attachment.publicToken
			? attachment.userId
			: undefined;
	}

	private async scheduleMirror() {
		const { kv } = this.ctx.storage;
		if (!kv.get<boolean>(MIRROR_DUE_KEY)) kv.put(MIRROR_DUE_KEY, true);
		await this.ringWithin(MIRROR_INTERVAL_MS);
	}

	private receivePresence(
		ws: WebSocket,
		attachment: Attachment & { state: 'joined' },
		update: Uint8Array,
	) {
		if (attachment.publicToken) return;
		const entries = presenceEntries(update);
		if (!entries.every(({ state }) => speaksAs(state, attachment.userId))) return;
		awarenessProtocol.applyAwarenessUpdate(this.awareness, update, ws);
		const presence = { ...attachment.presence };
		for (const { id } of entries) {
			const clock = this.awareness.meta.get(id)?.clock;
			if (clock === undefined) continue;
			if (this.awareness.getStates().has(id)) presence[id] = clock;
			else delete presence[id];
		}
		ws.serializeAttachment({ ...attachment, presence } satisfies Attachment);
		this.broadcast(awarenessMessage(update), ws, true);
	}

	/**
	 * Tells everyone else a closed socket's people have gone. After the room has slept its
	 * presence is empty, so the removal is written from the clocks the attachment kept. It is
	 * written at the last clock seen, which y-protocols applies to a removal, so a client that
	 * returns needs only advance its clock once to be seen again.
	 */
	private dropPresence(ws: WebSocket, attachment: Attachment & { state: 'joined' }) {
		const ids = Object.keys(attachment.presence).map(Number);
		if (ids.length === 0) return;
		const removal = encoding.createEncoder();
		encoding.writeVarUint(removal, ids.length);
		for (const id of ids) {
			const clock = Math.max(this.awareness.meta.get(id)?.clock ?? 0, attachment.presence[id] ?? 0);
			encoding.writeVarUint(removal, id);
			encoding.writeVarUint(removal, clock);
			encoding.writeVarString(removal, JSON.stringify(null));
		}
		const update = encoding.toUint8Array(removal);
		awarenessProtocol.applyAwarenessUpdate(this.awareness, update, null);
		this.broadcast(awarenessMessage(update), ws, true);
	}

	/**
	 * Sends a message to everyone joined but one socket. `from` is the member an update came
	 * from: members are told before the update itself (PLAN D151). A visitor by public link is
	 * told of no one, as with presence.
	 */
	private broadcast(message: Uint8Array, except: unknown, presence = false, from?: string) {
		for (const socket of this.ctx.getWebSockets()) {
			if (socket === except) continue;
			const attachment = socket.deserializeAttachment() as Attachment;
			if (attachment.state !== 'joined' || (presence && attachment.publicToken)) continue;
			try {
				if (from && !attachment.publicToken) this.send(socket, { type: 'from', userId: from });
				socket.send(message);
			} catch {
				// Closing; its close handler tidies up.
			}
		}
	}

	private send(ws: WebSocket, message: ServerMessage) {
		ws.send(encodeMessage(message));
	}
}

function awarenessMessage(update: Uint8Array): Uint8Array {
	const message = encoding.createEncoder();
	encoding.writeVarUint(message, BinaryKind.awareness);
	encoding.writeVarUint8Array(message, update);
	return encoding.toUint8Array(message);
}

/** The client ids an awareness update speaks for, each with the state it gives it: null to remove it. */
function presenceEntries(update: Uint8Array): { id: number; state: unknown }[] {
	const decoder = decoding.createDecoder(update);
	const count = decoding.readVarUint(decoder);
	const entries: { id: number; state: unknown }[] = [];
	for (let i = 0; i < count; i += 1) {
		const id = decoding.readVarUint(decoder);
		decoding.readVarUint(decoder);
		entries.push({ id, state: JSON.parse(decoding.readVarString(decoder)) });
	}
	return entries;
}

/**
 * Whether a presence shows the account whose socket sent it, or no one. The room vouches for the
 * id beside a presence, so the marks on its avatar (PLAN D91) are never another's; the name is
 * still the sender's own word.
 */
function speaksAs(state: unknown, userId: string): boolean {
	return state === null || (state as { user?: { id?: unknown } }).user?.id === userId;
}

/** True when an update carries nothing: no new items and nothing deleted. */
export function isEmptyUpdate(update: Uint8Array): boolean {
	const { structs, ds } = Y.decodeUpdate(update);
	return structs.length === 0 && ds.clients.size === 0;
}
