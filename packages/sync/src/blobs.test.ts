import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { drawnAtOf, thumbnailKey, thumbnailObject, worldBlobPrefixes } from './blobs';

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
