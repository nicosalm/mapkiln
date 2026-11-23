// The engine runs here, off the main thread.
import type { DeriveInput, SurfaceOp } from '@map/engine';
import { expose } from 'comlink';
import { FOLD_SAVE_DELAY_MS } from './config';
import { EngineSessions } from './engine-sessions';
import { indexedDbFoldStore } from './fold-store';

const sessions = new EngineSessions(indexedDbFoldStore, FOLD_SAVE_DELAY_MS);

const api = {
	derive: (worldId: string, input: DeriveInput) => sessions.derive(worldId, input),
	preview: (worldId: string, candidate: SurfaceOp) => sessions.preview(worldId, candidate),
	close: (worldId: string) => sessions.close(worldId),
};

export type EngineApi = typeof api;

expose(api);
