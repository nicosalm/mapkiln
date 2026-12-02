// Everything a deleted world kept in R2 goes with it (PLAN D38).
import { worldBlobPrefixes } from '@map/sync';

export async function purgeBlobs(blobs: R2Bucket, worldId: string): Promise<void> {
	for (const prefix of worldBlobPrefixes(worldId)) {
		let cursor: string | undefined;
		do {
			const listed = await blobs.list({ prefix, cursor });
			if (listed.objects.length > 0) await blobs.delete(listed.objects.map((object) => object.key));
			cursor = listed.truncated ? listed.cursor : undefined;
		} while (cursor);
	}
}
