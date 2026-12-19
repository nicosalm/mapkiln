// What a world keeps in R2 (DATA_MODEL §8), named alike by the app and the room, which write it,
// and by the room, which deletes it once the world is deleted for good. Postgres builds the same
// thumbnail key in `set_thumbnail`. An account's photo lies here too, under a prefix of its own.

const THUMBNAILS = 'thumbnails';
const VERSIONS = 'versions';
const CARDS = 'cards';
const AVATARS = 'avatars';
const IMAGE_EXTENSION = '.webp';
const DECIMAL = 10;

/** The prefixes under which everything of a world lies in R2. */
export function worldBlobPrefixes(worldId: string): string[] {
	return [`${THUMBNAILS}/${worldId}/`, `${VERSIONS}/${worldId}/`, `${CARDS}/${worldId}/`];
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
	return `${key}/${scheme}${IMAGE_EXTENSION}`;
}

/** When the thumbnail a key names was drawn; none for a key of another shape. */
export function drawnAtOf(key: string | null | undefined): number | undefined {
	const match = key ? /^thumbnails\/[0-9a-f-]+\/(\d+)$/.exec(key) : null;
	return match ? Number.parseInt(match[1] as string, DECIMAL) : undefined;
}

/**
 * Where a public world's card lies (PLAN D101), drawn of the world as it stood at that time:
 * each card in a folder of its own, so a later one never overwrites an earlier still shown.
 */
export function cardPrefix(worldId: string, drawnAtMs: number): string {
	return `${CARDS}/${worldId}/${drawnAtMs}/`;
}

/** The object holding a card in one color scheme. */
export function cardObject(worldId: string, drawnAtMs: number, scheme: string): string {
	return `${cardPrefix(worldId, drawnAtMs)}${scheme}${IMAGE_EXTENSION}`;
}

/**
 * Where an account's uploaded photo lies (PLAN D54): under a name of its own each time it is
 * replaced, so an address once shown never changes what it shows. Postgres keeps only the
 * newest, and the room deletes every other under the prefix.
 */
export function accountPhotoPrefix(accountId: string): string {
	return `${AVATARS}/${accountId}/`;
}

export function accountPhotoKey(accountId: string, name: string, extension: string): string {
	return `${accountPhotoPrefix(accountId)}${name}.${extension}`;
}
