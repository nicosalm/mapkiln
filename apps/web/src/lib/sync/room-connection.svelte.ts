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
	/** What they hold in their hand and carry over the map, and where its foot is, in world meters. */
	holding?: Holding;
}

export interface Holding {
	/** The entity of what is held: a piece, a settlement. */
	id: string;
	x: number;
	y: number;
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
	private nextPointer: Presence['pointer'];
	/** Whether something changed since this person's presence was last sent. */
	private unsent = false;
	/** What this person holds: told with the pointer that carries it. */
	private holding: Holding | undefined;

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
	 * it. Sent at most every `POINTER_SEND_MS`, the last position always, and only while someone
	 * else is in the world to see it: alone, a moving pointer would keep the room awake for no one.
	 */
	point(pointer: Presence['pointer']): void {
		this.nextPointer = pointer;
		this.sendSoon();
	}

	/**
	 * What this person holds and where, or undefined once it is let go: told at the pointer's pace,
	 * whether the pointer carries it or the keyboard. Letting go is told at once, so no one sees a
	 * thing held after it was put down.
	 */
	hold(holding: Holding | undefined): void {
		const letsGo = holding === undefined && this.holding !== undefined;
		this.holding = holding;
		if (letsGo) this.sendPresence();
		else if (holding) this.sendSoon();
	}

	private sendSoon(): void {
		if (this.pointerTimer !== undefined) {
			this.unsent = true;
			return;
		}
		this.sendPresence();
		this.pointerTimer = setTimeout(() => {
			this.pointerTimer = undefined;
			if (this.unsent) this.sendPresence();
		}, POINTER_SEND_MS);
	}

	/** Updates this person's name for everyone in the world. Visitors by public link have no name. */
	rename(name: string): void {
		const current = this.awareness.getLocalState() as Presence | null;
		if (!current || current.user.name === name) return;
		this.awareness.setLocalState({ ...current, user: { ...current.user, name } });
	}

	/** Whether anyone else is in the world. */
	private get accompanied(): boolean {
		return [...this.awareness.getStates().keys()].some((id) => id !== this.awareness.clientID);
	}

	private sendPresence(): void {
		this.unsent = false;
		const current = this.awareness.getLocalState() as Presence | null;
		if (!current || !this.accompanied) return;
		const { nextPointer: pointer, holding } = this;
		if (samePoint(pointer, current.pointer) && sameHolding(holding, current.holding)) return;
		this.show(current.user);
	}

	/** Tells the room who this person is, and where their pointer and what they hold are now. */
	private show(user: Presence['user']): void {
		const { nextPointer: pointer, holding } = this;
		this.awareness.setLocalState({
			user,
			...(pointer ? { pointer } : {}),
			...(holding ? { holding } : {}),
		} satisfies Presence);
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

	private onPresence = ({
		added,
		updated,
		removed,
	}: Record<'added' | 'updated' | 'removed', number[]>) => {
		// This person's own pointer is a change too, and none to the others.
		if ([...added, ...updated, ...removed].every((id) => id === this.awareness.clientID)) return;
		const others = new Map<number, Presence>();
		for (const [id, state] of this.awareness.getStates()) {
			if (id !== this.awareness.clientID && isPresence(state)) others.set(id, readable(state));
		}
		this.others = others;
		// Whoever has just come is shown this person again, changed or not: a room that has slept
		// has forgotten who is in it, and nothing was sent while there was no one to see it.
		const current = this.awareness.getLocalState() as Presence | null;
		if (current && added.some((id) => id !== this.awareness.clientID)) this.show(current.user);
	};
}

const settled = (state: RoomState) => state.synced || state.connection === 'refused';

const samePoint = (a: Presence['pointer'], b: Presence['pointer']) =>
	a?.x === b?.x && a?.y === b?.y;
const sameHolding = (a: Holding | undefined, b: Holding | undefined) =>
	a?.id === b?.id && samePoint(a, b);

/** What someone else says they hold, if it can be read: their client may be another version, or no client of ours. */
function readable(presence: Presence): Presence {
	const { holding } = presence;
	const whole =
		typeof holding?.id === 'string' && Number.isFinite(holding.x) && Number.isFinite(holding.y);
	return holding === undefined || whole ? presence : { ...presence, holding: undefined };
}

function isPresence(value: unknown): value is Presence {
	const user = (value as Presence | null)?.user;
	return typeof user?.id === 'string' && typeof user.name === 'string';
}
