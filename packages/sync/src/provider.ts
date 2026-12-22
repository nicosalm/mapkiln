// The client side of a world's room (DATA_MODEL §7): keeps a document and its presence in sync
// over one WebSocket, opening with the hello and nothing before it. It reconnects after a drop,
// stops where reconnecting cannot help, and counts what the room has yet to say it stored, so
// "saved" means kept on the server, not merely sent.
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import type * as Y from 'yjs';
import {
	BinaryKind,
	CloseCode,
	canWrite,
	encodeMessage,
	PROTOCOL_VERSION,
	parseServerMessage,
	type Refusal,
	type Rejection,
	type Role,
} from './protocol';

/** Waits between attempts after a drop, the last repeated until a connection holds. */
export const RECONNECT_DELAYS_MS = [500, 1_000, 2_000, 5_000, 10_000, 30_000] as const;

/** Codes after which the room will say the same again until something changes. */
const FINAL_CLOSES = new Map<number, Refusal>([
	[CloseCode.forbidden, 'forbidden'],
	[CloseCode.updateApp, 'update-app'],
	[CloseCode.badRequest, 'update-app'],
]);

const REMOTE = Symbol('room');

/**
 * The origin of a change the room passed on: what the document's transaction is tagged with, so
 * whoever reads the transaction can tell it came from the room, and from whom where the room said.
 */
export class RemoteChange {
	/** The account that made the change; none where the room did not say, as for what it had stored. */
	constructor(readonly userId: string | undefined) {}
}

/** The part of a WebSocket the provider uses, so this package needs no DOM. */
export interface RoomSocket {
	binaryType: string;
	send(data: string | Uint8Array): void;
	close(code?: number): void;
	onopen: (() => void) | null;
	onmessage: ((event: { data: unknown }) => void) | null;
	onclose: ((event: { code: number }) => void) | null;
}

/** Every runtime has these; the package's types leave them out with the rest of the platform. */
interface Timers {
	setTimeout(callback: () => void, delayMs: number): unknown;
	clearTimeout(handle: unknown): void;
}
const timers = globalThis as unknown as Timers;

export type Connection =
	/** Opening, or waiting to open again after a drop. */
	| 'connecting'
	| 'online'
	/** Disconnected on purpose: a hidden tab (PLAN D89) or a closed world. */
	| 'paused'
	/** The room turned the client away; `refusal` says why. */
	| 'refused';

export interface RoomState {
	connection: Connection;
	refusal?: Refusal;
	/** The person's role, once welcomed. */
	role?: Role;
	/** The document has caught up with the room at least once since the provider started. */
	synced: boolean;
	/** Edits made here that the room has not yet said it stored. */
	unsaved: boolean;
	/** Why the room stopped keeping this client's edits, if it did (PLAN D100). */
	rejection?: Rejection;
	docBytes?: number;
	limitBytes?: number;
}

export interface RoomProviderOptions {
	/** The room's WebSocket address. */
	url: string;
	doc: Y.Doc;
	awareness?: awarenessProtocol.Awareness;
	/** The newest document schema this client understands. */
	schema: number;
	/** A current access token; asked again on every connection. */
	token?: () => Promise<string | undefined>;
	/** A world's public link, opening it to view without an account, in place of a token (PLAN D41). */
	publicToken?: string;
	/** Opens the socket: the browser's WebSocket in the app, one with an Origin in tests. */
	createSocket: (url: string) => RoomSocket;
	onChange?: (state: RoomState) => void;
}

export class RoomProvider {
	private socket: RoomSocket | undefined;
	private attempt = 0;
	private retry: unknown;
	private welcomed = false;
	/** Sync step 2s and updates sent and not yet stored. */
	private pending = 0;
	/** Local edits made while no connection could carry them. */
	private offlineEdits = false;
	private stopped = false;
	private retriedToken = false;
	/** Who the room said made the update that comes next. */
	private from: string | undefined;
	private current: RoomState = { connection: 'connecting', synced: false, unsaved: false };

	constructor(private readonly options: RoomProviderOptions) {
		options.doc.on('update', this.onDocUpdate);
		options.awareness?.on('update', this.onPresence);
		void this.connect();
	}

	get state(): RoomState {
		return this.current;
	}

	/** Disconnects until `resume`, as a tab hidden for long does (PLAN D89). */
	pause(): void {
		if (this.stopped) return;
		this.stopped = true;
		timers.clearTimeout(this.retry);
		this.socket?.close();
		this.dropSocket();
		this.update({ connection: 'paused' });
	}

	resume(): void {
		if (!this.stopped || this.current.connection === 'refused') return;
		this.stopped = false;
		this.attempt = 0;
		void this.connect();
	}

	destroy(): void {
		this.pause();
		this.options.doc.off('update', this.onDocUpdate);
		this.options.awareness?.off('update', this.onPresence);
	}

	private async connect(): Promise<void> {
		if (this.stopped) return;
		this.update({ connection: 'connecting' });
		const { publicToken } = this.options;
		const token = publicToken ? undefined : await this.options.token?.();
		if (this.stopped) return;
		if (!token && !publicToken) {
			this.refuse('unauthorized');
			return;
		}
		const socket = this.options.createSocket(this.options.url);
		socket.binaryType = 'arraybuffer';
		this.socket = socket;
		socket.onopen = () => {
			socket.send(
				encodeMessage({
					type: 'hello',
					protocol: PROTOCOL_VERSION,
					schema: this.options.schema,
					...(publicToken ? { publicToken } : { token }),
				}),
			);
		};
		socket.onmessage = (event) => {
			if (socket === this.socket) this.receive(event.data);
		};
		socket.onclose = (event) => {
			if (socket === this.socket) this.onClose(event.code);
		};
	}

	/** Forgets the socket. What the room never said it stored goes again with the next sync step 2. */
	private dropSocket() {
		this.socket = undefined;
		this.welcomed = false;
		if (this.pending > 0) this.offlineEdits = true;
		this.pending = 0;
	}

	private onClose(code: number) {
		this.dropSocket();
		if (this.stopped) return;
		const final = FINAL_CLOSES.get(code);
		if (final) {
			this.refuse(final);
			return;
		}
		if (code === CloseCode.unauthorized) {
			if (this.retriedToken) {
				this.refuse('unauthorized');
				return;
			}
			this.retriedToken = true;
		}
		const delay = RECONNECT_DELAYS_MS[Math.min(this.attempt, RECONNECT_DELAYS_MS.length - 1)] ?? 0;
		this.attempt += 1;
		this.update({ connection: 'connecting', unsaved: this.offlineEdits || this.current.unsaved });
		this.retry = timers.setTimeout(() => void this.connect(), delay);
	}

	private refuse(refusal: Refusal) {
		this.stopped = true;
		this.socket?.close();
		this.socket = undefined;
		this.update({ connection: 'refused', refusal });
	}

	private receive(data: unknown) {
		if (typeof data === 'string') {
			this.receiveMessage(data);
			return;
		}
		const decoder = decoding.createDecoder(new Uint8Array(data as ArrayBuffer));
		const kind = decoding.readVarUint(decoder);
		if (kind === BinaryKind.sync) {
			const reply = encoding.createEncoder();
			encoding.writeVarUint(reply, BinaryKind.sync);
			const origin = new RemoteChange(this.from);
			this.from = undefined;
			const step = syncProtocol.readSyncMessage(decoder, reply, this.options.doc, origin);
			if (step === syncProtocol.messageYjsSyncStep1) this.sendTracked(reply);
			if (step === syncProtocol.messageYjsSyncStep2) this.update({ synced: true });
		} else if (kind === BinaryKind.awareness && this.options.awareness) {
			awarenessProtocol.applyAwarenessUpdate(
				this.options.awareness,
				decoding.readVarUint8Array(decoder),
				REMOTE,
			);
		}
	}

	private receiveMessage(text: string) {
		const message = parseServerMessage(text);
		if (!message) return;
		switch (message.type) {
			case 'welcome': {
				this.welcomed = true;
				this.attempt = 0;
				this.retriedToken = false;
				this.update({
					connection: 'online',
					role: message.role,
					docBytes: message.docBytes,
					limitBytes: message.limitBytes,
				});
				const step1 = encoding.createEncoder();
				encoding.writeVarUint(step1, BinaryKind.sync);
				syncProtocol.writeSyncStep1(step1, this.options.doc);
				this.socket?.send(encoding.toUint8Array(step1));
				// Setting the state again advances its clock past the room's word that this client
				// left, so the others take it up again.
				const local = this.options.awareness;
				if (local && local.getLocalState() !== null) local.setLocalState(local.getLocalState());
				break;
			}
			case 'refused':
				// A token refused may only have run out: the close that follows asks for a fresh one, once.
				if (message.reason !== 'unauthorized') this.refuse(message.reason);
				break;
			case 'rejected':
				this.pending = 0;
				this.update({ rejection: message.reason, unsaved: true });
				break;
			case 'role':
				// Made an editor again, this client's edits are taken once more.
				this.update({
					role: message.role,
					rejection:
						canWrite(message.role) && this.current.rejection === 'read-only'
							? undefined
							: this.current.rejection,
				});
				break;
			case 'from':
				this.from = message.userId;
				break;
			case 'stored':
				this.pending = Math.max(0, this.pending - 1);
				this.update({ unsaved: this.pending > 0 || this.offlineEdits || !!this.current.rejection });
				break;
		}
	}

	/** Sends a sync step 2 or an update, which the room answers with `stored`. */
	private sendTracked(message: encoding.Encoder) {
		if (!this.socket || this.current.rejection) return;
		this.pending += 1;
		this.offlineEdits = false;
		this.socket.send(encoding.toUint8Array(message));
		this.update({ unsaved: true });
	}

	private onDocUpdate = (update: Uint8Array, origin: unknown) => {
		if (origin instanceof RemoteChange) return;
		if (!this.welcomed || this.current.rejection) {
			this.offlineEdits = true;
			this.update({ unsaved: true });
			return;
		}
		const message = encoding.createEncoder();
		encoding.writeVarUint(message, BinaryKind.sync);
		syncProtocol.writeUpdate(message, update);
		this.sendTracked(message);
	};

	private onPresence = (
		{ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
		origin: unknown,
	) => {
		if (origin === REMOTE || !this.welcomed) return;
		this.sendPresence([...added, ...updated, ...removed]);
	};

	private sendPresence(ids: number[]) {
		const awareness = this.options.awareness;
		if (!awareness || !this.socket) return;
		const message = encoding.createEncoder();
		encoding.writeVarUint(message, BinaryKind.awareness);
		encoding.writeVarUint8Array(message, awarenessProtocol.encodeAwarenessUpdate(awareness, ids));
		this.socket.send(encoding.toUint8Array(message));
	}

	private update(change: Partial<RoomState>) {
		this.current = { ...this.current, ...change };
		this.options.onChange?.(this.current);
	}
}
