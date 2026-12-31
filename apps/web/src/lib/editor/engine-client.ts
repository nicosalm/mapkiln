import type {
	AreaOp,
	Derived,
	DeriveInput,
	Found,
	GroundPoint,
	NameHold,
	NameTaken,
	Pointing,
	Standing,
	Summit,
	Unnamed,
} from '@map/engine';
import { wrap } from 'comlink';
import { errorOf, tellOfWorker } from '../errors/failures-told';
import type { EngineApi } from './engine.worker';
import { type DerivedDelta, SceneReceiver } from './scene-delta';

/** What the editor needs from the engine; the worker implements it, tests can fake it. */
export interface Engine {
	/**
	 * Derives a world's map. What it works out is stored in this browser for the next opening,
	 * unless `kept` is false, as it is for a world someone only visits.
	 */
	derive(worldId: string, input: DeriveInput, kept?: boolean): Promise<Derived>;
	/** Everything at a point of the world's map as last derived, uppermost first. */
	pick(worldId: string, x: number, y: number, pointing: Pointing): Promise<Found[]>;
	/** Every zone of the world's map as last derived, with its outline at points `stepM` apart. */
	zones(worldId: string, stepM: number): Promise<Found[]>;
	/**
	 * Where the name of a polity about to be founded with these strokes would stand on the
	 * world's map as last derived; nothing where they would give it no land.
	 */
	standing(worldId: string, strokes: AreaOp[]): Promise<GroundPoint | undefined>;
	/**
	 * Where a settlement or a site put at a point would stand on the world's map as last
	 * derived: on the watercourse or the shore within `reachM` of it, or at the point itself.
	 */
	stand(worldId: string, at: GroundPoint, reachM: number): Promise<Standing>;
	/**
	 * Where a name taken in hand would stand if it were let go at a point of the world's map as
	 * last derived, and its labels there; nothing for a name the map does not set.
	 */
	holdName(worldId: string, taken: NameTaken): Promise<NameHold | undefined>;
	/**
	 * Where a name the world's map as last derived has no room for would stand put by hand where
	 * it stands best by itself, and its labels there.
	 */
	crowdedName(worldId: string, id: string): Promise<NameHold | undefined>;
	/** Where an area's name would stand by itself on the world's map as last derived. */
	roomiest(worldId: string, id: string): Promise<GroundPoint | undefined>;
	/** What the world's map as last derived holds that has no name and is large enough to ask for one. */
	unnamed(worldId: string): Promise<Unnamed[]>;
	/** The peak a point of the ground means on the world's map as last derived, if any. */
	peak(worldId: string, x: number, y: number): Promise<Summit | undefined>;
	/** A peak as the world's map as last derived shows it, by its id, if it shows. */
	summit(worldId: string, id: string): Promise<Summit | undefined>;
	close(worldId: string): Promise<void>;
}

/** An engine worker as the page reaches it. */
export interface EngineWorker {
	api: {
		derive(
			worldId: string,
			input: DeriveInput,
			holder: string,
			kept: boolean,
		): Promise<DerivedDelta>;
		pick(worldId: string, x: number, y: number, pointing: Pointing): Promise<Found[]>;
		zones(worldId: string, stepM: number): Promise<Found[]>;
		standing(worldId: string, strokes: AreaOp[]): Promise<GroundPoint | undefined>;
		stand(worldId: string, at: GroundPoint, reachM: number): Promise<Standing>;
		holdName(worldId: string, taken: NameTaken): Promise<NameHold | undefined>;
		crowdedName(worldId: string, id: string): Promise<NameHold | undefined>;
		roomiest(worldId: string, id: string): Promise<GroundPoint | undefined>;
		unnamed(worldId: string): Promise<Unnamed[]>;
		peak(worldId: string, x: number, y: number): Promise<Summit | undefined>;
		summit(worldId: string, id: string): Promise<Summit | undefined>;
		close(worldId: string): Promise<void>;
		/** Resolves once nothing a closed world left behind is still going on. */
		idle(): Promise<void>;
	};
	/** Rejects where the worker could not be started, as when its script did not load: it answers nothing then. */
	readonly unstarted: Promise<never>;
	terminate(): void;
}

interface WorldEngine {
	worker: EngineWorker;
	/** Names the page's store of the world's scene, so the worker sends only what changed. */
	holder: string;
	receiver: SceneReceiver;
	/** The latest closing of the world, until it is opened again: only that one lets the worker go. */
	closing?: symbol;
}

/** How long a worker started ahead waits for a world: longer than one takes to come on a slow line. */
export const AHEAD_KEPT_MS = 30_000;

/**
 * An engine to each world, in a worker of its own: a long derive of one world (a large world
 * made ready ahead of being opened) never keeps another world waiting. A world's worker goes
 * once the world is closed and what closing left it to do is done.
 */
export class WorldEngines implements Engine {
	readonly #engines = new Map<string, WorldEngine>();
	/** A worker with no world yet, which the next one opened takes. */
	#ahead?: { worker: EngineWorker; letGo: ReturnType<typeof setTimeout> };

	constructor(private readonly spawn: () => EngineWorker) {}

	/**
	 * Starts a worker for a world that is about to be opened, so that the engine's script and the
	 * map's faces are read while the world itself is on its way. Where a world is open they have
	 * been read, and none is started.
	 */
	startAhead(): void {
		if (this.#engines.size > 0) return;
		clearTimeout(this.#ahead?.letGo);
		const worker = this.#ahead?.worker ?? this.spawn();
		const drop = () => {
			if (this.#ahead?.worker !== worker) return;
			clearTimeout(this.#ahead.letGo);
			this.#ahead = undefined;
			worker.terminate();
		};
		this.#ahead = { worker, letGo: setTimeout(drop, AHEAD_KEPT_MS) };
		worker.unstarted.catch(drop);
	}

	#nextWorker(): EngineWorker {
		const ahead = this.#ahead;
		if (!ahead) return this.spawn();
		clearTimeout(ahead.letGo);
		this.#ahead = undefined;
		return ahead.worker;
	}

	async derive(worldId: string, input: DeriveInput, kept = true): Promise<Derived> {
		let engine = this.#engines.get(worldId);
		if (!engine) {
			engine = {
				worker: this.#nextWorker(),
				holder: crypto.randomUUID(),
				receiver: new SceneReceiver(),
			};
			this.#engines.set(worldId, engine);
			this.#dropUnstarted(worldId, engine);
		}
		engine.closing = undefined;
		const { worker, holder, receiver } = engine;
		const answer = worker.api.derive(worldId, input, holder, kept);
		return receiver.restore(await Promise.race([answer, worker.unstarted]));
	}

	/** Lets go a worker that could not be started, so that the world's next map asks a new one. */
	#dropUnstarted(worldId: string, engine: WorldEngine): void {
		engine.worker.unstarted.catch(() => {
			if (this.#engines.get(worldId) === engine) this.#engines.delete(worldId);
			engine.worker.terminate();
		});
	}

	async pick(worldId: string, x: number, y: number, pointing: Pointing): Promise<Found[]> {
		return (await this.#engines.get(worldId)?.worker.api.pick(worldId, x, y, pointing)) ?? [];
	}

	async zones(worldId: string, stepM: number): Promise<Found[]> {
		return (await this.#engines.get(worldId)?.worker.api.zones(worldId, stepM)) ?? [];
	}

	async standing(worldId: string, strokes: AreaOp[]): Promise<GroundPoint | undefined> {
		return await this.#engines.get(worldId)?.worker.api.standing(worldId, strokes);
	}

	async stand(worldId: string, at: GroundPoint, reachM: number): Promise<Standing> {
		return (await this.#engines.get(worldId)?.worker.api.stand(worldId, at, reachM)) ?? at;
	}

	async holdName(worldId: string, taken: NameTaken): Promise<NameHold | undefined> {
		return await this.#engines.get(worldId)?.worker.api.holdName(worldId, taken);
	}

	async crowdedName(worldId: string, id: string): Promise<NameHold | undefined> {
		return await this.#engines.get(worldId)?.worker.api.crowdedName(worldId, id);
	}

	async roomiest(worldId: string, id: string): Promise<GroundPoint | undefined> {
		return await this.#engines.get(worldId)?.worker.api.roomiest(worldId, id);
	}

	async unnamed(worldId: string): Promise<Unnamed[]> {
		return (await this.#engines.get(worldId)?.worker.api.unnamed(worldId)) ?? [];
	}

	async peak(worldId: string, x: number, y: number): Promise<Summit | undefined> {
		return await this.#engines.get(worldId)?.worker.api.peak(worldId, x, y);
	}

	async summit(worldId: string, id: string): Promise<Summit | undefined> {
		return await this.#engines.get(worldId)?.worker.api.summit(worldId, id);
	}

	async close(worldId: string): Promise<void> {
		const engine = this.#engines.get(worldId);
		if (!engine) return;
		const closing = Symbol(worldId);
		engine.closing = closing;
		// What the page held of the scene goes with the world: opened again, it is sent whole.
		engine.holder = crypto.randomUUID();
		engine.receiver = new SceneReceiver();
		const { worker } = engine;
		await worker.api.close(worldId);
		// The worker still draws the world's picture. It goes once that is done, unless the
		// world has been opened again meanwhile.
		void worker.api.idle().then(() => {
			if (engine.closing !== closing) return;
			this.#engines.delete(worldId);
			worker.terminate();
		});
	}
}

/** Rejects if a worker fails before it has answered anything. Later, a failure is that of a call. */
function unstarted(worker: Worker): Promise<never> {
	return new Promise((_, reject) => {
		const fail = (event: ErrorEvent) => reject(errorOf(event));
		worker.addEventListener('error', fail);
		worker.addEventListener('message', () => worker.removeEventListener('error', fail), {
			once: true,
		});
	});
}

let shared: WorldEngines | undefined;

function engines(): WorldEngines {
	shared ??= new WorldEngines(() => {
		const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
		tellOfWorker(worker, 'running the engine');
		return {
			api: wrap<EngineApi>(worker),
			unstarted: unstarted(worker),
			terminate: () => worker.terminate(),
		};
	});
	return shared;
}

/** The app's engine: a worker to each open world. */
export const workerEngine = (): Engine => engines();

/** Starts the engine ahead of a world that is about to be opened (`WorldEngines.startAhead`). */
export const startEngineAhead = (): void => engines().startAhead();
