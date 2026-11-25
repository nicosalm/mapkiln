// The pictures the worlds page shows on its cards. The engine worker draws and stores them
// (`preview.ts`); here they are read, and read again whenever the worker says one is new.
import type { ColorScheme } from '@map/scene';
import { indexedDbPreviewStore, type SnapshotStore } from '../editor/snapshot-store';
import { PREVIEW_CHANNEL, PREVIEW_SCHEMES } from './preview';

/** A world's picture in each color scheme, as an address an image can show. */
export type ShownPreview = Record<ColorScheme, string>;

function picturesOf(stored: unknown): Record<ColorScheme, Blob> | undefined {
	const picture = (stored as { picture?: Partial<Record<ColorScheme, unknown>> } | undefined)
		?.picture;
	if (!picture || !PREVIEW_SCHEMES.every((scheme) => picture[scheme] instanceof Blob)) {
		return undefined;
	}
	return picture as Record<ColorScheme, Blob>;
}

function release(shown: ShownPreview | undefined): void {
	for (const address of Object.values(shown ?? {})) URL.revokeObjectURL(address);
}

export class WorldPreviews {
	/** The picture of every world that has one, by world id. */
	shown = $state.raw<ReadonlyMap<string, ShownPreview>>(new Map());
	readonly #store: SnapshotStore;
	readonly #stored = new BroadcastChannel(PREVIEW_CHANNEL);

	constructor(store: SnapshotStore = indexedDbPreviewStore) {
		this.#store = store;
		this.#stored.onmessage = ({ data }) => {
			if (typeof data === 'string') void this.load([data]);
		};
	}

	/** Reads the pictures of the given worlds anew; a world with none shows none. */
	async load(worldIds: readonly string[]): Promise<void> {
		const read = await Promise.all(
			worldIds.map(async (id) => [id, picturesOf(await this.#store.load(id))] as const),
		);
		const shown = new Map(this.shown);
		for (const [id, pictures] of read) {
			release(shown.get(id));
			if (pictures) {
				shown.set(id, {
					light: URL.createObjectURL(pictures.light),
					dark: URL.createObjectURL(pictures.dark),
				});
			} else {
				shown.delete(id);
			}
		}
		this.shown = shown;
	}

	destroy(): void {
		this.#stored.close();
		for (const shown of this.shown.values()) release(shown);
		this.shown = new Map();
	}
}
