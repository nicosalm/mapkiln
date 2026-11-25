// The engine runs here, off the main thread.
import type { DeriveInput, Pointing } from '@map/engine';
import { expose } from 'comlink';
import { drawPreview, PREVIEW, PREVIEW_CHANNEL, previewKey } from '../worlds/preview';
import { SNAPSHOT_SAVE_DELAY_MS } from './config';
import { EngineSessions, type Pictures } from './engine-sessions';
import { type DerivedDelta, SceneSender } from './scene-delta';
import {
	indexedDbFoldStore,
	indexedDbPreviewStore,
	indexedDbSceneStore,
	noStore,
} from './snapshot-store';

/** A picture's pixels as an image a card can show. */
function imageOf(pixels: Uint8Array): Promise<Blob> {
	const canvas = new OffscreenCanvas(PREVIEW.widthPx, PREVIEW.heightPx);
	const context = canvas.getContext('2d');
	if (!context) throw new Error('2D canvas context unavailable');
	const image = new ImageData(new Uint8ClampedArray(pixels), PREVIEW.widthPx, PREVIEW.heightPx);
	context.putImageData(image, 0, 0);
	return canvas.convertToBlob({ type: PREVIEW.imageType, quality: PREVIEW.imageQuality });
}

/** Lets whatever has come in meanwhile (an edit to derive) run first. */
function nextTask(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve));
}

const pictureStored = new BroadcastChannel(PREVIEW_CHANNEL);
const pictures: Pictures = {
	store: indexedDbPreviewStore,
	key: previewKey,
	draw: async (input, { scene }, wanted) => {
		const pixels = await drawPreview(scene, input.style, async () => {
			await nextTask();
			return wanted();
		});
		if (!pixels) return undefined;
		return { light: await imageOf(pixels.light), dark: await imageOf(pixels.dark) };
	},
	stored: (worldId) => pictureStored.postMessage(worldId),
};

const sessions = new EngineSessions(
	{
		fold: indexedDbFoldStore,
		// In development the engine's code changes under one build id, and a scene stored by
		// the old code would be shown as if the new code had derived it: there every open derives.
		scene: import.meta.env.DEV ? noStore : indexedDbSceneStore,
	},
	SNAPSHOT_SAVE_DELAY_MS,
	__BUILD_ID__,
	pictures,
);
/** What each page holds of each world's scene, so only what changed is sent. */
const senders = new Map<string, { holder: string; sender: SceneSender }>();

const api = {
	/** `holder` names the page-side store the result goes to: a new one holds nothing yet. */
	derive: async (worldId: string, input: DeriveInput, holder: string): Promise<DerivedDelta> => {
		const derived = await sessions.derive(worldId, input);
		let sending = senders.get(worldId);
		if (sending?.holder !== holder) {
			sending = { holder, sender: new SceneSender() };
			senders.set(worldId, sending);
		}
		return sending.sender.shrink(derived);
	},
	pick: (worldId: string, x: number, y: number, pointing: Pointing) =>
		sessions.pick(worldId, x, y, pointing),
	close: (worldId: string) => {
		senders.delete(worldId);
		return sessions.close(worldId);
	},
};

export type EngineApi = typeof api;

expose(api);
