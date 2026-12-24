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
import { tellOfWorker } from '../errors/failures-told';
import type { EngineApi } from './engine.worker';
import { type DerivedDelta, SceneReceiver } from './scene-delta';

/** What the editor needs from the engine; the worker implements it, tests can fake it. */
export interface Engine {
	derive(worldId: string, input: DeriveInput): Promise<Derived>;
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
		derive(worldId: string, input: DeriveInput, holder: string): Promise<DerivedDelta>;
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

/**
 * An engine to each world, in a worker of its own: a long derive of one world (a large world
 * made ready ahead of being opened) never keeps another world waiting. A world's worker goes
 * once the world is closed and what closing left it to do is done.
 */
export class WorldEngines implements Engine {
	readonly #engines = new Map<string, WorldEngine>();

	constructor(private readonly spawn: () => EngineWorker) {}

	async derive(worldId: string, input: DeriveInput): Promise<Derived> {
		let engine = this.#engines.get(worldId);
		if (!engine) {
			engine = { worker: this.spawn(), holder: crypto.randomUUID(), receiver: new SceneReceiver() };
			this.#engines.set(worldId, engine);
		}
		engine.closing = undefined;
		const { worker, holder, receiver } = engine;
		return receiver.restore(await worker.api.derive(worldId, input, holder));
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

let shared: Engine | undefined;

/** The app's engine: a worker to each open world. */
export function workerEngine(): Engine {
	shared ??= new WorldEngines(() => {
		const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
		tellOfWorker(worker, 'running the engine');
		return { api: wrap<EngineApi>(worker), terminate: () => worker.terminate() };
	});
	return shared;
}
