// A client of a world's room for tests: a Yjs document and presence kept in sync over the
// room's protocol, through the test harness's WebSocket.
import { SCHEMA_VERSION } from '@map/doc';
import {
	BinaryKind,
	encodeMessage,
	PROTOCOL_VERSION,
	parseServerMessage,
	type ServerMessage,
} from '@map/sync';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import type { WorkerHandle } from 'wrangler';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';
import { NORMAL_CLOSURE } from '../src/http';

const REMOTE = Symbol('remote');
const WAIT_MS = 5_000;
const POLL_MS = 10;
/** Long enough for a message to arrive over the harness's local socket. */
const SETTLE_MS = 500;

export const ALLOWED_ORIGIN = 'http://localhost:5173';

type Fetch = WorkerHandle['fetch'];
type HarnessSocket = NonNullable<Awaited<ReturnType<Fetch>>['webSocket']>;

export interface ConnectOptions {
	token: string;
	origin?: string;
	schema?: number;
	protocol?: number;
	/** Sent in place of a hello, to test what the room does with it. */
	firstMessage?: string | Uint8Array<ArrayBuffer>;
}

export class TestClient {
	readonly doc = new Y.Doc();
	readonly awareness = new awarenessProtocol.Awareness(this.doc);
	readonly messages: ServerMessage[] = [];
	closed: { code: number; reason: string } | undefined;
	/** Set once this client closes its socket: from then on it sends nothing, whatever still arrives. */
	private closing = false;

	private constructor(private readonly ws: HarnessSocket) {
		clearInterval(this.awareness._checkInterval);
		ws.addEventListener('message', (event) => this.onMessage(event.data));
		ws.addEventListener('close', (event) => {
			this.closed = { code: event.code, reason: event.reason };
		});
		this.doc.on('update', (update: Uint8Array, origin: unknown) => {
			if (origin === REMOTE || !this.welcomed) return;
			const message = encoding.createEncoder();
			encoding.writeVarUint(message, BinaryKind.sync);
			syncProtocol.writeUpdate(message, update);
			this.send(encoding.toUint8Array(message));
		});
		this.awareness.on('update', ({ added, updated, removed }: AwarenessChange, origin: unknown) => {
			if (origin === REMOTE || !this.welcomed) return;
			this.sendPresence([...added, ...updated, ...removed]);
		});
	}

	static async connect(
		fetch: Fetch,
		worldId: string,
		options: ConnectOptions,
	): Promise<TestClient> {
		const response = await fetch(`http://realtime.test/world/${worldId}`, {
			headers: { upgrade: 'websocket', origin: options.origin ?? ALLOWED_ORIGIN },
		});
		const ws = response.webSocket;
		if (!ws) throw new Error(`No WebSocket: ${response.status}`);
		ws.accept();
		const client = new TestClient(ws);
		ws.send(
			options.firstMessage ??
				encodeMessage({
					type: 'hello',
					protocol: options.protocol ?? PROTOCOL_VERSION,
					schema: options.schema ?? SCHEMA_VERSION,
					token: options.token,
				}),
		);
		return client;
	}

	get welcomed(): boolean {
		return this.messages.some((message) => message.type === 'welcome');
	}

	map(): Y.Map<unknown> {
		return this.doc.getMap('test');
	}

	/** Sends over the socket while this client has not closed it. */
	private send(message: Uint8Array<ArrayBuffer>): void {
		if (!this.closing && this.closed === undefined) this.ws.send(message);
	}

	/** Sends bytes as they are, to test what the room does with a frame no client would make. */
	sendRaw(message: Uint8Array<ArrayBuffer>): void {
		this.send(message);
	}

	close(): void {
		this.closing = true;
		this.ws.close(NORMAL_CLOSURE);
	}

	/** Sends the whole of what this client holds again, as a client catching a room up does. */
	resendState(): void {
		const message = encoding.createEncoder();
		encoding.writeVarUint(message, BinaryKind.sync);
		syncProtocol.writeUpdate(message, Y.encodeStateAsUpdate(this.doc));
		this.send(encoding.toUint8Array(message));
	}

	private onMessage(data: unknown) {
		if (typeof data === 'string') {
			const message = parseServerMessage(data);
			if (!message) throw new Error(`Unexpected message ${data}`);
			this.messages.push(message);
			if (message.type === 'welcome') this.onWelcome();
			return;
		}
		const decoder = decoding.createDecoder(new Uint8Array(data as ArrayBuffer));
		const kind = decoding.readVarUint(decoder);
		if (kind === BinaryKind.sync) {
			const reply = encoding.createEncoder();
			encoding.writeVarUint(reply, BinaryKind.sync);
			syncProtocol.readSyncMessage(decoder, reply, this.doc, REMOTE);
			if (encoding.length(reply) > 1) this.send(encoding.toUint8Array(reply));
		} else if (kind === BinaryKind.awareness) {
			awarenessProtocol.applyAwarenessUpdate(
				this.awareness,
				decoding.readVarUint8Array(decoder),
				REMOTE,
			);
		}
	}

	private onWelcome() {
		const step1 = encoding.createEncoder();
		encoding.writeVarUint(step1, BinaryKind.sync);
		syncProtocol.writeSyncStep1(step1, this.doc);
		this.send(encoding.toUint8Array(step1));
		if (this.awareness.getLocalState() !== null) this.sendPresence([this.doc.clientID]);
	}

	private sendPresence(ids: number[]) {
		const message = encoding.createEncoder();
		encoding.writeVarUint(message, BinaryKind.awareness);
		encoding.writeVarUint8Array(
			message,
			awarenessProtocol.encodeAwarenessUpdate(this.awareness, ids),
		);
		this.send(encoding.toUint8Array(message));
	}
}

interface AwarenessChange {
	added: number[];
	updated: number[];
	removed: number[];
}

export async function waitFor(condition: () => boolean, what: string): Promise<void> {
	const deadline = Date.now() + WAIT_MS;
	while (!condition()) {
		if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	}
}

/** Waits long enough for a message that should not come to have arrived if it were sent. */
export function settle(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
}
