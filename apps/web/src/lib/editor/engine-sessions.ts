// Per-world engine state inside the worker: caches that make repeated derives cheap, and the
// stored fold and scene that make reopening cheap.
import {
	type AreaOp,
	type Clock,
	createCaches,
	type Derived,
	type DeriveInput,
	deriveMap,
	type EngineCaches,
	type Found,
	type GroundPoint,
	type NameHold,
	type NameTaken,
	nameCrowdedOut,
	nameHeldAt,
	type Pointing,
	peakOn,
	peakShown,
	pointStandingAt,
	polityStanding,
	restoreFold,
	restoreScene,
	roomiestOf,
	type SceneSnapshot,
	type Standing,
	type Summit,
	snapshotFold,
	snapshotScene,
	thingsAt,
	type Unnamed,
	unnamedThings,
	type WorldLayers,
	zonesShown,
} from '@map/engine';
import type { Bounds } from '@map/scene';
import type { SnapshotStore } from './snapshot-store';

export interface SnapshotStores {
	fold: SnapshotStore;
	scene: SnapshotStore;
}

/**
 * How a world's picture is made and kept (its card on the worlds page shows it). Drawing takes
 * a while, so it is done once edits pause, and given up when another edit lands first.
 */
export interface Pictures {
	store: SnapshotStore;
	/** What a picture is drawn from: equal keys mean the same picture. */
	key(input: DeriveInput): string;
	/** Draws the picture, or nothing once `wanted` says the map has moved on. */
	draw(input: DeriveInput, derived: Derived, wanted: () => boolean): Promise<unknown | undefined>;
	/** Told once a world's picture is stored. */
	stored?(worldId: string): void;
}

const sameBounds = (a: Bounds, b: Bounds) =>
	a.minX === b.minX && a.minY === b.minY && a.maxX === b.maxX && a.maxY === b.maxY;

/**
 * Starts the caches afresh where the world's edges moved (PLAN D133): what is cached was worked
 * out within the old edges, and many stages read them. The fold reads nothing of them and is kept.
 */
function renewForExtent(session: Session, input: DeriveInput): void {
	const before = session.latest?.input.view.extent;
	if (!before || sameBounds(before, input.view.extent)) return;
	session.caches = { ...createCaches(), fold: session.caches.fold };
}

interface Session {
	caches: EngineCaches;
	/** The latest scene and what it was derived from. */
	latest?: { input: DeriveInput; derived: Derived };
	/** The surface strokes whose fold is stored, so an unchanged world is not written again. */
	savedOps?: WorldLayers['surface'];
	/** The digest of the scene that is stored, likewise. */
	savedScene?: string;
	/** The key of the picture that is stored or being drawn, likewise. */
	pictured?: string;
	saveTimer?: ReturnType<typeof setTimeout>;
	/** Set from showing a stored scene until the engine has derived it for itself. */
	warmUp?: ReturnType<typeof setTimeout>;
	/** Whether what is worked out of the world is stored: nothing is, of one only visited. */
	kept: boolean;
	/** A derive still running when its world closed must not store anything afterwards. */
	closed: boolean;
}

export class EngineSessions {
	readonly #sessions = new Map<string, Promise<Session>>();
	/** The last write per world; a reopen waits for it, so it never reads an older snapshot. */
	readonly #writes = new Map<string, Promise<void>>();
	/** Pictures being drawn and stored: they go on after their worlds are closed. */
	readonly #drawing = new Set<Promise<void>>();

	constructor(
		private readonly stores: SnapshotStores,
		private readonly saveDelayMs: number,
		/** Names this build of the app: a scene another build stored is never shown. */
		private readonly build: string,
		private readonly pictures?: Pictures,
		/** What a derive times its stages by, where its timings are wanted. */
		private readonly clock?: Clock,
	) {}

	async derive(worldId: string, input: DeriveInput, kept = true): Promise<Derived> {
		const opening = !this.#sessions.has(worldId);
		const session = await this.#session(worldId, input);
		session.kept = kept;
		if (opening) {
			const snapshot = await this.stores.scene.load(worldId);
			const stored = restoreScene(snapshot, input, this.build);
			if (stored) {
				session.latest = { input, derived: stored };
				session.savedScene = (snapshot as SceneSnapshot).digest;
				// The stored scene goes out at once. The engine then derives it for itself, so
				// its caches are ready for the first edit.
				session.warmUp = setTimeout(() => this.#warmUp(session), 0);
				return stored;
			}
		}
		clearTimeout(session.warmUp);
		session.warmUp = undefined;
		renewForExtent(session, input);
		const derived = deriveMap(input, session.caches, this.clock);
		session.latest = { input, derived };
		this.#scheduleSave(worldId, session);
		return derived;
	}

	/**
	 * Everything at a point of a world's map as last derived, uppermost first; nothing for a
	 * world that is not open. A world showing its stored scene is derived first: names hold on
	 * to what the engine made, and it has made nothing yet.
	 */
	async pick(worldId: string, x: number, y: number, pointing: Pointing): Promise<Found[]> {
		const session = await this.#derived(worldId);
		return session ? thingsAt(session.caches.places, x, y, pointing) : [];
	}

	/** Every zone of a world's map as last derived, each with its outline; none for a world not open. */
	async zones(worldId: string, stepM: number): Promise<Found[]> {
		const session = await this.#derived(worldId);
		return session ? zonesShown(session.caches.places, stepM) : [];
	}

	/**
	 * Where the name of a polity about to be founded with some strokes would stand on a world's
	 * map as last derived: on the land they would give it. Nothing where they would give it
	 * none, and nothing for a world that is not open.
	 */
	async standing(worldId: string, strokes: readonly AreaOp[]): Promise<GroundPoint | undefined> {
		const session = await this.#derived(worldId);
		if (!session?.latest) return undefined;
		return polityStanding(session.latest.input, strokes, session.caches);
	}

	/**
	 * Where a settlement or a site put at a point would stand on a world's map as last derived:
	 * on the watercourse or the shore within `reachM` of the point, and otherwise at the point
	 * itself, as it does for a world that is not open.
	 */
	async stand(worldId: string, at: GroundPoint, reachM: number): Promise<Standing> {
		const session = await this.#derived(worldId);
		if (!session?.latest) return at;
		return pointStandingAt(session.latest.input, at, reachM, session.caches);
	}

	/**
	 * Where a name taken in hand would stand if it were let go at a point of a world's map as
	 * last derived, and its labels there; nothing for a world that is not open, or a name the
	 * map does not set.
	 */
	async holdName(worldId: string, taken: NameTaken): Promise<NameHold | undefined> {
		const session = await this.#derived(worldId);
		if (!session?.latest) return undefined;
		return nameHeldAt(session.latest.input, session.caches, taken);
	}

	/**
	 * Where a name a world's map as last derived has no room for would stand put by hand where it
	 * stands best by itself, and its labels there; nothing for a world that is not open, or a
	 * name of a kind that is not put by hand.
	 */
	async crowdedName(worldId: string, id: string): Promise<NameHold | undefined> {
		const session = await this.#derived(worldId);
		if (!session?.latest) return undefined;
		return nameCrowdedOut(session.latest.input, session.caches, id);
	}

	/**
	 * Where an area's name would stand by itself on a world's map as last derived: the roomiest
	 * point of its ground; nothing for a world that is not open, or a name set across no ground.
	 */
	async roomiest(worldId: string, id: string): Promise<GroundPoint | undefined> {
		const session = await this.#derived(worldId);
		if (!session?.latest) return undefined;
		return roomiestOf(session.latest.input, session.caches, id);
	}

	/**
	 * What a world's map as last derived holds that has no name and is large enough to ask for
	 * one; nothing for a world that is not open.
	 */
	async unnamed(worldId: string): Promise<Unnamed[]> {
		const session = await this.#derived(worldId);
		return session?.latest ? unnamedThings(session.caches.places) : [];
	}

	/**
	 * The peak a point of the ground means on a world's map as last derived: the one whose slopes
	 * stand highest there; nothing where none reach, or for a world that is not open.
	 */
	async peak(worldId: string, x: number, y: number): Promise<Summit | undefined> {
		const session = await this.#derived(worldId);
		if (!session?.latest) return undefined;
		return peakOn(session.latest.input, session.caches, x, y);
	}

	/** A peak as a world's map as last derived shows it, by its id; nothing where it does not show. */
	async summit(worldId: string, id: string): Promise<Summit | undefined> {
		const session = await this.#derived(worldId);
		return session?.latest ? peakShown(session.caches, id) : undefined;
	}

	/** A world's session with its map derived by the engine itself, if the world is open. */
	async #derived(worldId: string): Promise<Session | undefined> {
		const session = await this.#sessions.get(worldId);
		if (!session || session.closed) return undefined;
		if (session.warmUp !== undefined) {
			clearTimeout(session.warmUp);
			this.#warmUp(session);
		}
		return session;
	}

	/** Stores the latest fold and scene right away and forgets the world's caches. */
	async close(worldId: string): Promise<void> {
		const pending = this.#sessions.get(worldId);
		this.#sessions.delete(worldId);
		const session = await pending;
		if (!session) return;
		clearTimeout(session.saveTimer);
		clearTimeout(session.warmUp);
		await this.#save(worldId, session);
		session.closed = true;
	}

	/**
	 * Resolves once nothing a closed world left behind is still going on: no picture is being
	 * drawn or stored. Whoever keeps the engine running for that alone may then let it go.
	 */
	async idle(): Promise<void> {
		while (this.#drawing.size > 0) await Promise.allSettled([...this.#drawing]);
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
		restoreFold(caches.fold, await this.stores.fold.load(worldId), input.frame);
		return { caches, kept: true, closed: false };
	}

	#warmUp(session: Session): void {
		session.warmUp = undefined;
		if (session.closed || !session.latest) return;
		deriveMap(session.latest.input, session.caches);
	}

	#scheduleSave(worldId: string, session: Session): void {
		clearTimeout(session.saveTimer);
		if (session.closed) return;
		session.saveTimer = setTimeout(() => void this.#save(worldId, session), this.saveDelayMs);
	}

	/**
	 * Draws and stores the world's picture, unless the one stored is of this very map. Not
	 * waited for: it goes on after its world is closed, and gives way to the next edit.
	 */
	async #picture(worldId: string, session: Session): Promise<void> {
		const { pictures } = this;
		const { latest } = session;
		if (!pictures || !latest) return;
		const key = pictures.key(latest.input);
		if (session.pictured === key) return;
		session.pictured = key;
		const stored = (await pictures.store.load(worldId)) as { key?: unknown } | undefined;
		if (stored?.key === key) return;
		const wanted = () => session.latest === latest;
		const picture = wanted()
			? await pictures.draw(latest.input, latest.derived, wanted)
			: undefined;
		if (picture === undefined) {
			// Given up for a newer map: that one's save draws its own.
			if (session.pictured === key) session.pictured = undefined;
			return;
		}
		// When it was drawn tells it apart from the world's thumbnail drawn in another browser.
		await pictures.store.save(worldId, { key, picture, drawnAt: Date.now() });
		pictures.stored?.(worldId);
	}

	#save(worldId: string, session: Session): Promise<void> {
		const { latest } = session;
		if (session.closed || !session.kept || !latest) return Promise.resolve();
		const drawing: Promise<void> = this.#picture(worldId, session).finally(() => {
			this.#drawing.delete(drawing);
		});
		this.#drawing.add(drawing);
		const { input, derived } = latest;
		const surface = input.layers.surface;
		const fold =
			surface === session.savedOps
				? undefined
				: snapshotFold(session.caches.fold, surface, input.frame);
		const snapshot = snapshotScene(input, derived, this.build);
		const scene = snapshot.digest === session.savedScene ? undefined : snapshot;
		if (!fold && !scene) return Promise.resolve();
		if (fold) session.savedOps = surface;
		if (scene) session.savedScene = scene.digest;
		const write = (this.#writes.get(worldId) ?? Promise.resolve()).then(async () => {
			if (fold) await this.stores.fold.save(worldId, fold);
			if (scene) await this.stores.scene.save(worldId, scene);
		});
		this.#writes.set(worldId, write);
		return write;
	}
}
