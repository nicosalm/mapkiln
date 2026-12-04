import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
	cardObject,
	cardPrefix,
	drawnAtOf,
	thumbnailKey,
	thumbnailObject,
	versionObject,
	worldBlobPrefixes,
} from './blobs';

describe('blob keys', () => {
	it('reads back when a thumbnail was drawn, and its objects lie under the world’s prefix', () => {
		fc.assert(
			fc.property(fc.uuid(), fc.nat(), (worldId, drawnAtMs) => {
				const key = thumbnailKey(worldId, drawnAtMs);
				expect(drawnAtOf(key)).toBe(drawnAtMs);
				const [prefix] = worldBlobPrefixes(worldId);
				expect(thumbnailObject(key, 'dark').startsWith(prefix as string)).toBe(true);
			}),
		);
	});

	it('keeps a version under one of the world’s prefixes, and no other world’s', () => {
		fc.assert(
			fc.property(fc.uuid(), fc.uuid(), fc.uuid(), (worldId, otherId, versionId) => {
				fc.pre(worldId !== otherId);
				const object = versionObject(worldId, versionId);
				expect(worldBlobPrefixes(worldId).some((prefix) => object.startsWith(prefix))).toBe(true);
				expect(worldBlobPrefixes(otherId).some((prefix) => object.startsWith(prefix))).toBe(false);
			}),
		);
	});

	it('keeps each card apart, under its world’s prefix and no other world’s', () => {
		fc.assert(
			fc.property(
				fc.uuid(),
				fc.uuid(),
				fc.nat(),
				fc.nat(),
				(worldId, otherId, drawnAtMs, laterMs) => {
					fc.pre(worldId !== otherId && drawnAtMs !== laterMs);
					const object = cardObject(worldId, drawnAtMs, 'light');
					expect(object.startsWith(cardPrefix(worldId, drawnAtMs))).toBe(true);
					expect(object.startsWith(cardPrefix(worldId, laterMs))).toBe(false);
					expect(worldBlobPrefixes(worldId).some((prefix) => object.startsWith(prefix))).toBe(true);
					expect(worldBlobPrefixes(otherId).some((prefix) => object.startsWith(prefix))).toBe(
						false,
					);
				},
			),
		);
	});

	it('reads no time from a key of another shape', () => {
		for (const key of [
			undefined,
			null,
			'',
			'thumbnails/abc/',
			'snapshots/abc/12',
			'thumbnails/abc/12/x',
		]) {
			expect(drawnAtOf(key)).toBeUndefined();
		}
	});
});
