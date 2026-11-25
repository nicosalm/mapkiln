import type { Derived, DeriveInput, Found, Pointing } from '@map/engine';
import { wrap } from 'comlink';
import type { EngineApi } from './engine.worker';
import { SceneReceiver } from './scene-delta';

/** What the editor needs from the engine; the worker implements it, tests can fake it. */
export interface Engine {
	derive(worldId: string, input: DeriveInput): Promise<Derived>;
	/** Everything at a point of the world's map as last derived, uppermost first. */
	pick(worldId: string, x: number, y: number, pointing: Pointing): Promise<Found[]>;
	close(worldId: string): Promise<void>;
}

let shared: Engine | undefined;

/** One engine worker for the app, shared by every open world. */
export function workerEngine(): Engine {
	if (!shared) {
		const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
		const remote = wrap<EngineApi>(worker);
		/** The scene held for each open world, so the worker sends only what changed. */
		const held = new Map<string, { holder: string; receiver: SceneReceiver }>();
		shared = {
			derive: async (worldId, input) => {
				let holding = held.get(worldId);
				if (!holding) {
					holding = { holder: crypto.randomUUID(), receiver: new SceneReceiver() };
					held.set(worldId, holding);
				}
				return holding.receiver.restore(await remote.derive(worldId, input, holding.holder));
			},
			pick: (worldId, x, y, pointing) => remote.pick(worldId, x, y, pointing),
			close: (worldId) => {
				held.delete(worldId);
				return remote.close(worldId);
			},
		};
	}
	return shared;
}
