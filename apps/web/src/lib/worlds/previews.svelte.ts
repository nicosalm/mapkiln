// The pictures the worlds page shows on its cards. The engine worker draws and stores them
// (`preview.ts`); here they are read, and read again whenever the worker says one is new.
import type { ColorScheme } from '@map/scene';
import { drawnAtOf } from '@map/sync';
import { indexedDbPreviewStore, type SnapshotStore } from '../editor/snapshot-store';
import { PREVIEW_CHANNEL, PREVIEW_SCHEMES } from './picture-format';
import { thumbnailUrl } from './thumbnails';

/** A world's picture in each color scheme, as an address an image can show. */
export type ShownPreview = Record<ColorScheme, string>;

/** A world's picture as the engine stored it, and when it was drawn where that is known. */
export interface StoredPicture {
	pictures: Record<ColorScheme, Blob>;
	drawnAt?: number;
}

export function storedPicture(stored: unknown): StoredPicture | undefined {
	const record = stored as
		| { picture?: Partial<Record<ColorScheme, unknown>>; drawnAt?: unknown }
		| undefined;
	const picture = record?.picture;
	if (!picture || !PREVIEW_SCHEMES.every((scheme) => picture[scheme] instanceof Blob)) {
		return undefined;
	}
	const drawnAt = typeof record.drawnAt === 'number' ? record.drawnAt : undefined;
	return { pictures: picture as Record<ColorScheme, Blob>, drawnAt };
}

const OBJECT_URL = 'blob:';

function release(shown: ShownPreview | undefined): void {
	for (const address of Object.values(shown ?? {})) {
		if (address.startsWith(OBJECT_URL)) URL.revokeObjectURL(address);
	}
}

/** A world's thumbnail in each scheme, as an image asks for it; none for a key that names no drawing. */
function thumbnailShown(worldId: string, key: string | undefined): ShownPreview | undefined {
	return key && drawnAtOf(key) !== undefined
		? { light: thumbnailUrl(worldId, key, 'light'), dark: thumbnailUrl(worldId, key, 'dark') }
		: undefined;
}

export class WorldPreviews {
	/** The picture of every world that has one, by world id. */
	shown = $state.raw<ReadonlyMap<string, ShownPreview>>(new Map());
	readonly #store: SnapshotStore;
	readonly #stored = new BroadcastChannel(PREVIEW_CHANNEL);
	#thumbnails: ReadonlyMap<string, string> = new Map();
	#destroyed = false;

	constructor(store: SnapshotStore = indexedDbPreviewStore) {
		this.#store = store;
		this.#stored.onmessage = ({ data }) => {
			if (typeof data === 'string') void this.load([data]);
		};
	}

	/**
	 * Shows these thumbnails (by world id) at once where a world shows no picture yet: what the
	 * page draws from its first frame, from the browser's cache, while `load` reads the pictures
	 * drawn in this browser (PLAN D124).
	 */
	showThumbnails(thumbnails: ReadonlyMap<string, string>): void {
		this.#thumbnails = thumbnails;
		const shown = new Map(this.shown);
		for (const [id, key] of thumbnails) {
			const thumbnail = thumbnailShown(id, key);
			if (thumbnail && !shown.has(id)) shown.set(id, thumbnail);
		}
		this.shown = shown;
	}

	/**
	 * Reads the pictures of the given worlds anew: the one drawn in this browser, or the world's
	 * thumbnail where that is newer or the only one (`thumbnails`, by world id, the owner's
	 * alone). A world with neither shows none. A thumbnail already shown stays where this
	 * browser's picture is the same drawing, so the page reads it no second time.
	 */
	async load(
		worldIds: readonly string[],
		thumbnails: ReadonlyMap<string, string> = this.#thumbnails,
	): Promise<void> {
		this.#thumbnails = thumbnails;
		const read = await Promise.all(
			worldIds.map(async (id) => [id, storedPicture(await this.#store.load(id))] as const),
		);
		// An address made for a picture holds it in memory until it is let go, and no one is left to.
		if (this.#destroyed) return;
		const shown = new Map(this.shown);
		for (const [id, stored] of read) {
			const key = thumbnails.get(id);
			const thumbnail = thumbnailShown(id, key);
			const thumbnailAt = drawnAtOf(key);
			const showing = shown.get(id);
			if (
				stored &&
				thumbnail &&
				stored.drawnAt === thumbnailAt &&
				showing?.light === thumbnail.light
			) {
				continue;
			}
			release(showing);
			if (stored && (thumbnailAt === undefined || (stored.drawnAt ?? 0) >= thumbnailAt)) {
				shown.set(id, {
					light: URL.createObjectURL(stored.pictures.light),
					dark: URL.createObjectURL(stored.pictures.dark),
				});
			} else if (thumbnail) {
				shown.set(id, thumbnail);
			} else {
				shown.delete(id);
			}
		}
		this.shown = shown;
	}

	destroy(): void {
		this.#destroyed = true;
		this.#stored.close();
		for (const shown of this.shown.values()) release(shown);
		this.shown = new Map();
	}
}
