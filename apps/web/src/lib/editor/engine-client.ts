import type { Derived, DeriveInput } from '@map/engine';
import type { Ring } from '@map/scene';
import { wrap } from 'comlink';
import type { EngineApi } from './engine.worker';
import type { PreviewRequest } from './engine-sessions';

/** What the editor needs from the engine; the worker implements it, tests can fake it. */
export interface Engine {
	derive(worldId: string, input: DeriveInput): Promise<Derived>;
	preview(worldId: string, request: PreviewRequest): Promise<Ring[]>;
	close(worldId: string): Promise<void>;
}

let shared: Engine | undefined;

/** One engine worker for the app, shared by every open world. */
export function workerEngine(): Engine {
	if (!shared) {
		const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
		const remote = wrap<EngineApi>(worker);
		shared = {
			derive: (worldId, input) => remote.derive(worldId, input),
			preview: (worldId, request) => remote.preview(worldId, request),
			close: (worldId) => remote.close(worldId),
		};
	}
	return shared;
}
