// The engine runs here, off the main thread.
import type { DeriveInput } from '@map/engine';
import { expose } from 'comlink';
import { FOLD_SAVE_DELAY_MS } from './config';
import { EngineSessions } from './engine-sessions';
import { indexedDbFoldStore } from './fold-store';
import { type DerivedDelta, SceneSender } from './scene-delta';

const sessions = new EngineSessions(indexedDbFoldStore, FOLD_SAVE_DELAY_MS);
/** What each page holds of each world's scene, so only what changed is sent. */
const senders = new Map<string, { holder: string; sender: SceneSender }>();

const api = {
	/** `holder` names the page-side store the result goes to: a new one holds nothing yet. */
	derive: async (worldId: string, input: DeriveInput, holder: string): Promise<DerivedDelta> => {
		const derived = await sessions.derive(worldId, input);
		let sending = senders.get(worldId);
		if (sending?.holder !== holder) {
			sending = { holder, sender: new SceneSender() };
			senders.set(worldId, sending);
		}
		return sending.sender.shrink(derived);
	},
	close: (worldId: string) => {
		senders.delete(worldId);
		return sessions.close(worldId);
	},
};

export type EngineApi = typeof api;

expose(api);
