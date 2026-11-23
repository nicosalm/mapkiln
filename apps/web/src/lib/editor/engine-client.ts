import type { Derived, DeriveInput } from '@map/engine';
import { wrap } from 'comlink';
import type { EngineApi } from './engine.worker';

export type Derive = (input: DeriveInput) => Promise<Derived>;

/** Runs the engine off the main thread so drawing never stalls. */
export function workerDerive(): Derive {
	const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
	const engine = wrap<EngineApi>(worker);
	return (input) => engine.derive(input);
}
