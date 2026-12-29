// Everything a deleted world kept in R2 goes with it (PLAN D38), and an account keeps one photo
// (PLAN D54).
import { accountPhotoPrefix, versionObject, worldBlobPrefixes } from '@map/sync';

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

/** A version whose row Postgres has deleted, its plan keeping it no longer. */
export interface ExpiredVersion {
	world: string;
	version: string;
}

export async function purgeVersions(
	blobs: R2Bucket,
	versions: readonly ExpiredVersion[],
): Promise<void> {
	await blobs.delete(versions.map(({ world, version }) => versionObject(world, version)));
}

/** Deletes every photo of an account's but the one it shows, if any: all of them once it is gone. */
export async function purgePhotos(
	blobs: R2Bucket,
	accountId: string,
	keep: string | null,
): Promise<void> {
	// Listed whole before any goes, so deleting never moves a page out from under the listing.
	const gone: string[] = [];
	let cursor: string | undefined;
	do {
		const listed = await blobs.list({ prefix: accountPhotoPrefix(accountId), cursor });
		for (const object of listed.objects) if (object.key !== keep) gone.push(object.key);
		cursor = listed.truncated ? listed.cursor : undefined;
	} while (cursor);
	if (gone.length > 0) await blobs.delete(gone);
}
