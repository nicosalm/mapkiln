import { FoldCache, restoreFold, snapshotFold } from '@map/engine';
import { archipelago, FIXTURE_FRAME } from '@map/engine/fixtures';
import { describe, expect, it } from 'vitest';
import { indexedDbFoldStore } from './fold-store';

describe('indexedDbFoldStore', () => {
	it('round-trips a fold through IndexedDB and removes it', async () => {
		const id = `world_${crypto.randomUUID()}`;
		const ops = archipelago();
		const cache = new FoldCache();
		cache.fold(ops, FIXTURE_FRAME);
		await indexedDbFoldStore.save(id, snapshotFold(cache, ops, FIXTURE_FRAME));

		const restored = new FoldCache();
		expect(restoreFold(restored, await indexedDbFoldStore.load(id), FIXTURE_FRAME)).toBe(true);
		const before = restored.replayed;
		restored.fold(ops, FIXTURE_FRAME);
		expect(restored.replayed).toBe(before);

		await indexedDbFoldStore.remove(id);
		expect(await indexedDbFoldStore.load(id)).toBeUndefined();
	});

	it('reads nothing for a world it never stored', async () => {
		expect(await indexedDbFoldStore.load(`world_${crypto.randomUUID()}`)).toBeUndefined();
	});
});
