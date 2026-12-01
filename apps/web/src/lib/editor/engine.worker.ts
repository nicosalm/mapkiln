// The engine runs here, off the main thread: one worker to each open world.

import { BUILD_ID } from 'virtual:build-id';
import type { AreaOp, DeriveInput, GroundPoint, NameTaken, Pointing } from '@map/engine';
import { DEFAULT_TYPEFACE } from '@map/text';
import { expose } from 'comlink';
import { drawPreview, PREVIEW, PREVIEW_CHANNEL, previewKey } from '../worlds/preview';
import { SNAPSHOT_SAVE_DELAY_MS } from './config';
import { EngineSessions, type Pictures } from './engine-sessions';
import { faces } from './faces';
import { type DerivedDelta, SceneSender } from './scene-delta';
import { indexedDbFoldStore, indexedDbPreviewStore, indexedDbSceneStore } from './snapshot-store';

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
		scene: indexedDbSceneStore,
	},
	SNAPSHOT_SAVE_DELAY_MS,
	BUILD_ID,
	pictures,
);
/** What each page holds of each world's scene, so only what changed is sent. */
const senders = new Map<string, { holder: string; sender: SceneSender }>();

const api = {
	/** `holder` names the page-side store the result goes to: a new one holds nothing yet. */
	derive: async (worldId: string, input: DeriveInput, holder: string): Promise<DerivedDelta> => {
		// The page cannot send faces: those of the world's typeface are read here, once, and set
		// every name. Until they can be read the map is derived without names, and they are asked
		// for again next time.
		const read = await faces(input.typeface ?? DEFAULT_TYPEFACE).catch((error: unknown) => {
			console.error('The faces names are set in could not be read', error);
			return undefined;
		});
		const derived = await sessions.derive(worldId, read ? { ...input, faces: read } : input);
		let sending = senders.get(worldId);
		if (sending?.holder !== holder) {
			sending = { holder, sender: new SceneSender() };
			senders.set(worldId, sending);
		}
		return sending.sender.shrink(derived);
	},
	pick: (worldId: string, x: number, y: number, pointing: Pointing) =>
		sessions.pick(worldId, x, y, pointing),
	zones: (worldId: string, stepM: number) => sessions.zones(worldId, stepM),
	standing: (worldId: string, strokes: AreaOp[]) => sessions.standing(worldId, strokes),
	stand: (worldId: string, at: GroundPoint, reachM: number) => sessions.stand(worldId, at, reachM),
	holdName: (worldId: string, taken: NameTaken) => sessions.holdName(worldId, taken),
	crowdedName: (worldId: string, id: string) => sessions.crowdedName(worldId, id),
	roomiest: (worldId: string, id: string) => sessions.roomiest(worldId, id),
	peak: (worldId: string, x: number, y: number) => sessions.peak(worldId, x, y),
	summit: (worldId: string, id: string) => sessions.summit(worldId, id),
	close: (worldId: string) => {
		senders.delete(worldId);
		return sessions.close(worldId);
	},
	idle: () => sessions.idle(),
};

export type EngineApi = typeof api;

expose(api);
