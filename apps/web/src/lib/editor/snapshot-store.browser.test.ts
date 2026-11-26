import {
	type DeriveInput,
	deriveMap,
	FoldCache,
	restoreFold,
	restoreScene,
	snapshotFold,
	snapshotScene,
} from '@map/engine';
import {
	archipelago,
	FIXTURE_EXTENT,
	FIXTURE_FRAME,
	FIXTURE_METERS_PER_MM,
} from '@map/engine/fixtures';
import { fantasyPack, inkStyle } from '@map/packs';
import { describe, expect, it } from 'vitest';
import { indexedDbFoldStore, indexedDbSceneStore } from './snapshot-store';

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

const BUILD = 'this build';

describe('indexedDbSceneStore', () => {
	it('round-trips a scene through IndexedDB, typed arrays and all, and removes it', async () => {
		const id = `world_${crypto.randomUUID()}`;
		const input: DeriveInput = {
			layers: { surface: archipelago(), relief: [], cover: [], political: [] },
			frame: FIXTURE_FRAME,
			view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
			style: inkStyle,
			content: fantasyPack,
		};
		const derived = deriveMap(input);
		await indexedDbSceneStore.save(id, snapshotScene(input, derived, BUILD));
		const restored = restoreScene(await indexedDbSceneStore.load(id), input, BUILD);
		expect(restored?.scene).toEqual(derived.scene);

		await indexedDbSceneStore.remove(id);
		expect(await indexedDbSceneStore.load(id)).toBeUndefined();
	});
});
