// The engine runs here, off the main thread.
import type { DeriveInput, Pointing } from '@map/engine';
import { expose } from 'comlink';
import { SNAPSHOT_SAVE_DELAY_MS } from './config';
import { EngineSessions } from './engine-sessions';
import { type DerivedDelta, SceneSender } from './scene-delta';
import { indexedDbFoldStore, indexedDbSceneStore, noStore } from './snapshot-store';

const sessions = new EngineSessions(
	{
		fold: indexedDbFoldStore,
		// In development the engine's code changes under one build id, and a scene stored by
		// the old code would be shown as if the new code had derived it: there every open derives.
		scene: import.meta.env.DEV ? noStore : indexedDbSceneStore,
	},
	SNAPSHOT_SAVE_DELAY_MS,
	__BUILD_ID__,
);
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
	pick: (worldId: string, x: number, y: number, pointing: Pointing) =>
		sessions.pick(worldId, x, y, pointing),
	close: (worldId: string) => {
		senders.delete(worldId);
		return sessions.close(worldId);
	},
};

export type EngineApi = typeof api;

expose(api);
