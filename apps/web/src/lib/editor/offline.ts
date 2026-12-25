// What the editor fetches ahead once a world's map has appeared, while the page is idle, so that the rest of
// the session works without a connection (PLAN §1, local-first): the export worker's code,
// every typeface's files, the pieces and the flags' symbols, which are otherwise first fetched when an
// export starts or one of them is first shown. Opening or reloading a page still needs one (an offline-installable app is
// DEFERRED).
import { loadExportWorker } from '../export/export';
import { fetchEveryFace } from './faces';
import { symbolArt } from './flags';
import { pieceArt } from './piece-art';

/** How long the page may stay busy before the fetches start anyway. */
const IDLE_TIMEOUT_MS = 5_000;

function whenIdle(): Promise<void> {
	return new Promise((resolve) => {
		if ('requestIdleCallback' in window)
			requestIdleCallback(() => resolve(), { timeout: IDLE_TIMEOUT_MS });
		else setTimeout(resolve, IDLE_TIMEOUT_MS);
	});
}

/** Fetches what the editor fetches ahead, once the page is idle. A fetch that fails is tried again at the first real use. */
export async function fetchAheadForOffline(): Promise<void> {
	await whenIdle();
	await Promise.allSettled([loadExportWorker(), fetchEveryFace(), pieceArt(), symbolArt()]);
}
