import { accountPhotoKey } from '@map/sync';
import { describe, expect, it } from 'vitest';
import { purgePhotos } from '../src/blobs';

/** A bucket holding these keys, listing them a page at a time as R2 does. */
function bucket(keys: string[], pageSize = 2) {
	const held = new Set(keys);
	return {
		held,
		list: async ({ prefix, cursor }: { prefix: string; cursor?: string }) => {
			const all = [...held].filter((key) => key.startsWith(prefix)).sort();
			const start = cursor ? Number(cursor) : 0;
			const page = all.slice(start, start + pageSize);
			const more = start + pageSize < all.length;
			return {
				objects: page.map((key) => ({ key })),
				truncated: more,
				cursor: more ? String(start + pageSize) : undefined,
			};
		},
		delete: async (gone: string[]) => {
			for (const key of gone) held.delete(key);
		},
	};
}

const ADA = '11111111-1111-4111-8111-111111111111';
const BO = '22222222-2222-4222-8222-222222222222';

describe('an account’s photos', () => {
	it('keep only the one shown, however many were left, and nobody else’s', async () => {
		const shown = accountPhotoKey(ADA, 'c', 'webp');
		const blobs = bucket([
			accountPhotoKey(ADA, 'a', 'webp'),
			accountPhotoKey(ADA, 'b', 'png'),
			shown,
			accountPhotoKey(ADA, 'd', 'webp'),
			accountPhotoKey(BO, 'a', 'webp'),
		]);
		await purgePhotos(blobs as unknown as R2Bucket, ADA, shown);
		expect([...blobs.held].sort()).toEqual([shown, accountPhotoKey(BO, 'a', 'webp')].sort());
	});

	it('all go once none is to be kept', async () => {
		const blobs = bucket([accountPhotoKey(ADA, 'a', 'webp'), accountPhotoKey(ADA, 'b', 'webp')]);
		await purgePhotos(blobs as unknown as R2Bucket, ADA, null);
		expect([...blobs.held]).toEqual([]);
	});
});
