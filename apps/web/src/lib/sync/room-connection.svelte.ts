// A world's connection to its room, as the editor shows it (PLAN D89, D100): reactive state
// from the provider, the person's presence, and a tab left hidden for long letting go of the
// connection, so it stops taking in others' edits that nobody is looking at.
import {
	RoomProvider,
	type RoomProviderOptions,
	type RoomSocket,
	type RoomState,
	roomPath,
} from '@map/sync';
import { Awareness } from 'y-protocols/awareness';
import type * as Y from 'yjs';

/**
 * A hidden tab disconnects after this long (PLAN D89). A hidden tab sends nothing, so its room
 * hibernates and costs nothing either way; this bounds the work a forgotten tab does taking in
 * others' edits, while one returned to within a break resumes at once.
 */
export const IDLE_DISCONNECT_MS = 30 * 60_000;
/** A moving pointer is sent at most this often: smooth enough to follow, light on the room. */
export const POINTER_SEND_MS = 50;

/** What a person shows the others in a world: who they are, and where their pointer is. */
export interface Presence {
	user: { id: string; name: string };
	/** Where the pointer is over the map, in world meters; absent while it is off the map. */
	pointer?: { x: number; y: number };
}

export interface RoomConnectionOptions {
	realtimeUrl: string;
	worldId: string;
	doc: Y.Doc;
	schema: number;
	/** A member's access token; or else `publicToken`, for a visitor by public link. */
	token?: () => Promise<string | undefined>;
	publicToken?: string;
	/** Who this person is to the others; a visitor by public link is no one, and sends no presence. */
	user?: Presence['user'];
	/** The browser's WebSocket unless a test gives another. */
	createSocket?: (url: string) => RoomSocket;
	/** Told each state of the connection as it comes, outside any component. */
	onState?: (state: RoomState) => void;
}

export class RoomConnection {
	state = $state<RoomState>({ connection: 'connecting', synced: false, unsaved: false });
	/** The others in the world, by their presence client id. */
	others = $state<Map<number, Presence>>(new Map());
	readonly awareness: Awareness;
	private readonly provider: RoomProvider;
	private idleTimer: ReturnType<typeof setTimeout> | undefined;
	private waiting: ((state: RoomState) => void)[] = [];
	private pointerTimer: ReturnType<typeof setTimeout> | undefined;
	private nextPointer: Presence['pointer'] | null = null;

	constructor(options: RoomConnectionOptions) {
		this.awareness = new Awareness(options.doc);
		// Presence is sent when it changes, never renewed on a timer: a renewal every 15 s would
		// keep the room awake for as long as a tab stays open (PLAN D89). The room says when
		// someone leaves, so nobody's presence needs to time out.
		clearInterval(this.awareness._checkInterval);
		this.awareness.setLocalState(options.user ? ({ user: options.user } satisfies Presence) : null);
		this.awareness.on('change', this.onPresence);
		const url = new URL(roomPath(options.worldId), options.realtimeUrl);
		const providerOptions: RoomProviderOptions = {
			url: url.href,
			doc: options.doc,
			awareness: this.awareness,
			schema: options.schema,
			token: options.token,
			publicToken: options.publicToken,
			createSocket:
				options.createSocket ?? ((address) => new WebSocket(address) as unknown as RoomSocket),
			onChange: (state) => {
				this.state = state;
				options.onState?.(state);
				if (settled(state)) for (const resolve of this.waiting.splice(0)) resolve(state);
			},
		};
		this.provider = new RoomProvider(providerOptions);
		document.addEventListener('visibilitychange', this.onVisibility);
	}

	/**
	 * Where this person's pointer is over the map, in world meters, or undefined once it leaves
	 * it. Sent at most every `POINTER_SEND_MS`, the last position always.
	 */
	point(pointer: Presence['pointer']): void {
		this.nextPointer = pointer;
		if (this.pointerTimer !== undefined) return;
		this.sendPointer();
		this.pointerTimer = setTimeout(() => {
			this.pointerTimer = undefined;
			if (this.nextPointer !== null) this.sendPointer();
		}, POINTER_SEND_MS);
	}

	/** Updates this person's name for everyone in the world. Visitors by public link have no name. */
	rename(name: string): void {
		const current = this.awareness.getLocalState() as Presence | null;
		if (!current || current.user.name === name) return;
		this.awareness.setLocalState({ ...current, user: { ...current.user, name } });
	}

	private sendPointer() {
		const pointer = this.nextPointer ?? undefined;
		this.nextPointer = null;
		const current = this.awareness.getLocalState() as Presence | null;
		if (!current) return;
		const same =
			pointer &&
			current.pointer &&
			pointer.x === current.pointer.x &&
			pointer.y === current.pointer.y;
		if (same || (!pointer && !current.pointer)) return;
		this.awareness.setLocalState({ ...current, pointer });
	}

	/** Connects again at once, after an idle pause. */
	reconnect(): void {
		this.provider.resume();
	}

	/** Resolves once the document has caught up with the room, or the room has refused. */
	whenSynced(): Promise<RoomState> {
		if (settled(this.state)) return Promise.resolve(this.state);
		return new Promise((resolve) => this.waiting.push(resolve));
	}

	destroy(): void {
		clearTimeout(this.idleTimer);
		clearTimeout(this.pointerTimer);
		document.removeEventListener('visibilitychange', this.onVisibility);
		this.awareness.off('change', this.onPresence);
		this.provider.destroy();
		this.awareness.destroy();
	}

	private onVisibility = () => {
		clearTimeout(this.idleTimer);
		if (document.hidden) {
			this.idleTimer = setTimeout(() => this.provider.pause(), IDLE_DISCONNECT_MS);
		} else if (this.state.connection === 'paused') {
			this.provider.resume();
		}
	};

	private onPresence = () => {
		const others = new Map<number, Presence>();
		for (const [id, state] of this.awareness.getStates()) {
			if (id !== this.awareness.clientID && isPresence(state)) others.set(id, state);
		}
		this.others = others;
	};
}

const settled = (state: RoomState) => state.synced || state.connection === 'refused';

function isPresence(value: unknown): value is Presence {
	const user = (value as Presence | null)?.user;
	return typeof user?.id === 'string' && typeof user.name === 'string';
}
