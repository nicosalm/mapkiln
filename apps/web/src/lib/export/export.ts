// A world's map exported as an image or an SVG document (PLAN §5, Export): the part of the page
// its card shows, its land with clear water round it, drawn by the arithmetic the screen's
// shader runs. The surface is drawn in workers at once: an image's a band of rows at a time,
// an SVG document's a few of its pieces at a time. What people put on the map is the SVG
// backend's own vectors, drawn over an image's surface, so an image and an SVG document of the
// same map agree.

import {
	colorsOf,
	DEFAULT_SURFACE_PIXELS_PER_MM,
	type ResolvedPalette,
	sceneToSvg,
	surfacePieces,
} from '@map/export-svg';
import type { PieceArtSet } from '@map/pieces';
import type { Bounds, ColorScheme, Scene } from '@map/scene';
import type { FaceSet } from '@map/text';
import { type Remote, wrap } from 'comlink';
import { pieceArt } from '../editor/piece-art';
import { tellOfWorker } from '../errors/failures-told';
import type { ExportApi, SurfaceFrame, SurfaceSource } from './export.worker';

export { IMAGE_SIZES, type ImageSize } from './sizes';

/** A map exported as a PNG image or an SVG document. */
export type ExportFormat = 'image' | 'vector';

/** Rows a worker draws at a time: few enough that the work spreads evenly and the bar moves. */
const BAND_ROWS = 64;
/** Pieces of an SVG document's surface a worker draws at a time, for the same reasons. */
const PIECES_AT_ONCE = 8;
/** At most this many workers draw at once, however many cores the device has. */
const MAX_WORKERS = 8;
/** The share of the wait the surface takes; the names, lines and marks and the file take the rest. */
const SURFACE_SHARE = 0.9;
const CHANNELS = 4;

/** What is exported: a derived scene, in a style's colors for one scheme, within `bounds`, its names set in `faces`. */
export interface ExportRequest {
	scene: Scene;
	palette: ResolvedPalette;
	bounds: Bounds;
	faces: FaceSet | undefined;
	/** The scheme `palette` is of: what the pieces are lit in. */
	scheme: ColorScheme;
}

/** An image's size in pixels: its longer side as asked, the other as the map's shape gives it. */
export function pixelsFor(
	bounds: Bounds,
	longSidePx: number,
): { widthPx: number; heightPx: number } {
	const width = bounds.maxX - bounds.minX;
	const height = bounds.maxY - bounds.minY;
	return width >= height
		? { widthPx: longSidePx, heightPx: Math.max(1, Math.round((longSidePx * height) / width)) }
		: { widthPx: Math.max(1, Math.round((longSidePx * width) / height)), heightPx: longSidePx };
}

function sourceOf({ scene, palette }: ExportRequest): SurfaceSource {
	return {
		tiles: scene.items,
		sea: scene.sea,
		climate: scene.climate,
		terrain: scene.terrain,
		colors: colorsOf(palette),
	};
}

interface ExportWorker {
	api: Remote<ExportApi>;
	terminate: () => void;
}

function exportWorker(): ExportWorker {
	const worker = new Worker(new URL('./export.worker.ts', import.meta.url), { type: 'module' });
	tellOfWorker(worker, 'exporting');
	return { api: wrap<ExportApi>(worker), terminate: () => worker.terminate() };
}

/**
 * Loads the export worker's code once and ends it, so that an export works later without a
 * connection: a worker's code is otherwise first fetched when an export starts.
 */
export async function loadExportWorker(): Promise<void> {
	const worker = exportWorker();
	try {
		await worker.api.ready();
	} finally {
		worker.terminate();
	}
}

/**
 * Runs `work` with as many workers as the device's cores allow, each given the surface first,
 * and ends them all after, however it ends. Once `signal` aborts, the workers stop where they
 * are and the export fails with the signal's reason.
 */
async function withWorkers<T>(
	source: SurfaceSource,
	signal: AbortSignal,
	work: (workers: ExportWorker[]) => Promise<T>,
): Promise<T> {
	signal.throwIfAborted();
	// A browser that does not say how many cores it has draws in one worker.
	const count = Math.max(1, Math.min(MAX_WORKERS, (navigator.hardwareConcurrency ?? 1) - 1));
	const workers = Array.from({ length: count }, exportWorker);
	let stopped: (reason: unknown) => void = () => {};
	const aborted = new Promise<never>((_, reject) => {
		stopped = reject;
	});
	const stop = () => stopped(signal.reason);
	signal.addEventListener('abort', stop, { once: true });
	try {
		await Promise.race([Promise.all(workers.map(({ api }) => api.surface(source))), aborted]);
		return await Promise.race([work(workers), aborted]);
	} finally {
		signal.removeEventListener('abort', stop);
		for (const worker of workers) worker.terminate();
	}
}

/** Hands out `count` jobs, a few at a time, to whichever worker is free, and says how far it has come. */
async function shareOut(
	workers: ExportWorker[],
	count: number,
	atOnce: number,
	run: (api: Remote<ExportApi>, from: number, to: number) => Promise<void>,
	onProgress: (share: number) => void,
): Promise<void> {
	let next = 0;
	let done = 0;
	await Promise.all(
		workers.map(async ({ api }) => {
			while (next < count) {
				const from = next;
				const to = Math.min(count, from + atOnce);
				next = to;
				await run(api, from, to);
				done += to - from;
				onProgress((done / count) * SURFACE_SHARE);
			}
		}),
	);
}

/** The pictures of a scene's pieces, where it has any: an export without them would leave the pieces out unsaid. */
async function piecesOf({ scene, scheme }: ExportRequest): Promise<{
	pieces?: { art: PieceArtSet; scheme: ColorScheme };
}> {
	return scene.pieces?.length ? { pieces: { art: await pieceArt(), scheme } } : {};
}

/** Draws an SVG document over what `context` holds, at the context's size. */
async function drawSvg(context: OffscreenCanvasRenderingContext2D, svg: string): Promise<void> {
	const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
	try {
		const image = new Image();
		image.src = url;
		await image.decode();
		context.drawImage(image, 0, 0, context.canvas.width, context.canvas.height);
	} finally {
		URL.revokeObjectURL(url);
	}
}

/**
 * The map as a PNG image whose longer side is `longSidePx`. `onProgress` hears how much of the wait is behind,
 * from 0 to 1.
 */
export function exportImage(
	request: ExportRequest & { longSidePx: number },
	onProgress: (share: number) => void,
	signal: AbortSignal,
): Promise<Blob> {
	const { scene, palette, bounds, faces, longSidePx } = request;
	const { widthPx, heightPx } = pixelsFor(bounds, longSidePx);
	const frame: SurfaceFrame = { bounds, width: widthPx, height: heightPx };
	return withWorkers(sourceOf(request), signal, async (workers) => {
		const pixels = new Uint8ClampedArray(widthPx * heightPx * CHANNELS);
		await shareOut(
			workers,
			heightPx,
			BAND_ROWS,
			async (api, from, to) => {
				pixels.set(await api.band(frame, from, to), from * widthPx * CHANNELS);
			},
			onProgress,
		);
		const canvas = new OffscreenCanvas(widthPx, heightPx);
		const context = canvas.getContext('2d');
		if (!context) throw new Error('2D canvas context unavailable');
		context.putImageData(new ImageData(pixels, widthPx, heightPx), 0, 0);
		const vectors = sceneToSvg(scene, palette, {
			...(await piecesOf(request)),
			faces,
			bounds,
			vectorsOnly: true,
			pixels: { width: widthPx, height: heightPx },
		});
		await drawSvg(context, vectors);
		signal.throwIfAborted();
		const image = await canvas.convertToBlob({ type: 'image/png' });
		onProgress(1);
		return image;
	});
}

/** The map as an SVG document. `onProgress` hears how much of the wait is behind, from 0 to 1. */
export function exportVector(
	request: ExportRequest,
	onProgress: (share: number) => void,
	signal: AbortSignal,
): Promise<Blob> {
	const { scene, palette, bounds, faces } = request;
	const pieces = surfacePieces(scene, DEFAULT_SURFACE_PIXELS_PER_MM, bounds);
	return withWorkers(sourceOf(request), signal, async (workers) => {
		const drawn = new Array<string>(pieces.length);
		await shareOut(
			workers,
			pieces.length,
			PIECES_AT_ONCE,
			async (api, from, to) => {
				const images = await api.pieces(pieces.slice(from, to));
				images.forEach((image, k) => {
					drawn[from + k] = image;
				});
			},
			onProgress,
		);
		const svg = sceneToSvg(scene, palette, {
			...(await piecesOf(request)),
			faces,
			bounds,
			surface: drawn.join(''),
		});
		onProgress(1);
		return new Blob([svg], { type: 'image/svg+xml' });
	});
}
