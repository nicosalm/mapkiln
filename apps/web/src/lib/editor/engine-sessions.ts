// Per-world engine state inside the worker: caches that make repeated derives cheap, and the
// stored fold that makes reopening cheap.
import {
	type AreaLayerId,
	type AreaOp,
	createCaches,
	type Derived,
	type DeriveInput,
	deriveMap,
	type EngineCaches,
	previewArea,
	previewStroke,
	restoreFold,
	type SurfaceOp,
	snapshotFold,
	type WorldLayers,
} from '@map/engine';
import type { Ring } from '@map/scene';
import type { FoldStore } from './fold-store';

/** A stroke being drawn, on the layer it paints. */
export type PreviewRequest =
	| { layer: 'surface'; candidate: SurfaceOp }
	| { layer: AreaLayerId; candidate: AreaOp };

interface Session {
	caches: EngineCaches;
	input?: DeriveInput;
	/** The surface strokes whose fold is stored, so an unchanged world is not written again. */
	savedOps?: WorldLayers['surface'];
	saveTimer?: ReturnType<typeof setTimeout>;
	/** A derive still running when its world closed must not store anything afterwards. */
	closed: boolean;
}

export class EngineSessions {
	readonly #sessions = new Map<string, Promise<Session>>();
	/** The last write per world; a reopen waits for it, so it never reads an older fold. */
	readonly #writes = new Map<string, Promise<void>>();
	/** Each preview gets a fresh id, so the fold cache never mistakes one candidate for another. */
	#previewCount = 0;

	constructor(
		private readonly store: FoldStore,
		private readonly saveDelayMs: number,
	) {}

	async derive(worldId: string, input: DeriveInput): Promise<Derived> {
		const session = await this.#session(worldId, input);
		const derived = deriveMap(input, session.caches);
		session.input = input;
		this.#scheduleSave(worldId, session);
		return derived;
	}

	/** Exactly the area a stroke would change, given the strokes last derived. */
	async preview(worldId: string, request: PreviewRequest): Promise<Ring[]> {
		const session = await this.#sessions.get(worldId);
		if (!session?.input) return [];
		this.#previewCount += 1;
		const id = `preview_${this.#previewCount}`;
		return request.layer === 'surface'
			? previewStroke(session.input, { ...request.candidate, id }, session.caches)
			: previewArea(session.input, request.layer, { ...request.candidate, id }, session.caches);
	}

	/** Stores the latest fold right away and forgets the world's caches. */
	async close(worldId: string): Promise<void> {
		const pending = this.#sessions.get(worldId);
		this.#sessions.delete(worldId);
		const session = await pending;
		if (!session) return;
		clearTimeout(session.saveTimer);
		await this.#save(worldId, session);
		session.closed = true;
	}

	#session(worldId: string, input: DeriveInput): Promise<Session> {
		let session = this.#sessions.get(worldId);
		if (!session) {
			session = this.#open(worldId, input);
			this.#sessions.set(worldId, session);
		}
		return session;
	}

	async #open(worldId: string, input: DeriveInput): Promise<Session> {
		const caches = createCaches();
		await this.#writes.get(worldId);
		restoreFold(caches.fold, await this.store.load(worldId), input.frame);
		return { caches, closed: false };
	}

	#scheduleSave(worldId: string, session: Session): void {
		clearTimeout(session.saveTimer);
		if (session.closed) return;
		session.saveTimer = setTimeout(() => void this.#save(worldId, session), this.saveDelayMs);
	}

	#save(worldId: string, session: Session): Promise<void> {
		const input = session.input;
		const surface = input?.layers.surface;
		if (session.closed || !input || !surface || surface === session.savedOps) {
			return Promise.resolve();
		}
		const snapshot = snapshotFold(session.caches.fold, surface, input.frame);
		if (!snapshot) return Promise.resolve();
		session.savedOps = surface;
		const write = (this.#writes.get(worldId) ?? Promise.resolve()).then(() =>
			this.store.save(worldId, snapshot),
		);
		this.#writes.set(worldId, write);
		return write;
	}
}
