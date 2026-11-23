// The engine runs here, off the main thread.
import type { DeriveInput } from '@map/engine';
import { expose } from 'comlink';
import { FOLD_SAVE_DELAY_MS } from './config';
import { EngineSessions, type PreviewRequest } from './engine-sessions';
import { indexedDbFoldStore } from './fold-store';

const sessions = new EngineSessions(indexedDbFoldStore, FOLD_SAVE_DELAY_MS);

const api = {
	derive: (worldId: string, input: DeriveInput) => sessions.derive(worldId, input),
	preview: (worldId: string, request: PreviewRequest) => sessions.preview(worldId, request),
	close: (worldId: string) => sessions.close(worldId),
};

export type EngineApi = typeof api;

expose(api);
