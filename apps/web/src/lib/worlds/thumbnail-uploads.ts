// Sending the pictures this browser draws of the account's own worlds to R2 as their thumbnails.
import { drawnAtOf } from '@map/sync';
import { indexedDbPreviewStore, type SnapshotStore } from '../editor/snapshot-store';
import { type CloudContext, findCloudWorld } from './cloud';
import { PREVIEW_CHANNEL } from './picture-format';
import { storedPicture } from './previews.svelte';
import { THUMBNAIL, THUMBNAIL_SCHEMES, thumbnailPath } from './thumbnails';

/** Sends a picture the engine stored, where its world is a cloud world of this account's own. */
export async function sendThumbnail(
	cloud: CloudContext,
	worldId: string,
	store: SnapshotStore = indexedDbPreviewStore,
	send: typeof fetch = fetch,
): Promise<void> {
	const picture = storedPicture(await store.load(worldId));
	if (picture?.drawnAt === undefined) return;
	const world = await findCloudWorld(cloud.client, worldId);
	if (world?.role !== 'owner' || (drawnAtOf(world.thumbnailKey) ?? 0) >= picture.drawnAt) return;
	const form = new FormData();
	form.set(THUMBNAIL.drawnAtField, String(picture.drawnAt));
	for (const scheme of THUMBNAIL_SCHEMES) form.set(scheme, picture.pictures[scheme]);
	await send(thumbnailPath(worldId), { method: 'PUT', body: form });
}

/**
 * Sends each picture the engine stores, from any page while someone is signed in. A picture that
 * fails to go stays in this browser; the next one drawn goes in its place.
 */
export function sendThumbnails(cloud: CloudContext): () => void {
	const stored = new BroadcastChannel(PREVIEW_CHANNEL);
	stored.onmessage = ({ data }) => {
		if (typeof data === 'string') void sendThumbnail(cloud, data).catch(() => undefined);
	};
	return () => stored.close();
}
