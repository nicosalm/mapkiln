// What a world keeps in R2 (DATA_MODEL §8), named alike by the app and the room, which write it,
// and by the room, which deletes it once the world is deleted for good. Postgres builds the same
// thumbnail key in `set_thumbnail`.

const THUMBNAILS = 'thumbnails';
const VERSIONS = 'versions';
const THUMBNAIL_EXTENSION = '.webp';
const DECIMAL = 10;

/** The prefixes under which everything of a world lies in R2. */
export function worldBlobPrefixes(worldId: string): string[] {
	return [`${THUMBNAILS}/${worldId}/`, `${VERSIONS}/${worldId}/`];
}

/** Where a version of a world (PLAN M6, version history) keeps the world's state as it was. */
export function versionObject(worldId: string, versionId: string): string {
	return `${VERSIONS}/${worldId}/${versionId}`;
}

/** A world's thumbnail drawn at that time: the key the world's row names. */
export function thumbnailKey(worldId: string, drawnAtMs: number): string {
	return `${THUMBNAILS}/${worldId}/${drawnAtMs}`;
}

/** The object holding a thumbnail in one color scheme. */
export function thumbnailObject(key: string, scheme: string): string {
	return `${key}/${scheme}${THUMBNAIL_EXTENSION}`;
}

/** When the thumbnail a key names was drawn; none for a key of another shape. */
export function drawnAtOf(key: string | null | undefined): number | undefined {
	const match = key ? /^thumbnails\/[0-9a-f-]+\/(\d+)$/.exec(key) : null;
	return match ? Number.parseInt(match[1] as string, DECIMAL) : undefined;
}
