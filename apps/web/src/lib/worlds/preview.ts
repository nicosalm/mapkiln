// A world's picture for its card on the worlds page: its land, framed, drawn from the derived
// scene by the same arithmetic the screen and export use, without WebGL. The engine worker
// draws it a few rows at a time once edits pause, in the world's own style and in both color
// schemes, so that a card can show it whichever theme the page is in.
import type { DeriveInput } from '@map/engine';
import { inputDigest } from '@map/engine';
import type { StylePack } from '@map/packs';
import {
	type Bounds,
	type ColorRole,
	type ColorScheme,
	groundSource,
	type Rgb,
	type Scene,
	SURFACE_MARGIN,
	SURFACE_SAMPLES,
	SURFACE_TILE_CELLS,
	surfaceRaster,
} from '@map/scene';
import { PICTURE_FORMAT, PREVIEW_SCHEMES } from './picture-format';

export const PREVIEW = {
	/** Clear water kept either side of the land, as a share of the picture's width. */
	marginShare: 0.08,
	/**
	 * The least a picture shows, as a share of the world's width: an islet is drawn no larger
	 * than the map holds detail for.
	 */
	leastShare: 0.125,
	/** Rows drawn at a time: between two such bands the engine can take up an edit. */
	bandRows: 16,
	/** The quality a picture is kept at, as its image type. */
	imageQuality: 0.9,
	/** Raised when pictures drawn by older code should be drawn again. */
	version: 3,
} as const;

/** A world's picture in each color scheme: opaque RGBA, row by row from the north-west. */
export type PreviewPixels = Record<ColorScheme, Uint8Array>;

const HALF = 0.5;
const HEX_RADIX = 16;
/** Red, green, blue and opacity. */
const CHANNELS = 4;
const T = SURFACE_TILE_CELLS;

/**
 * What a world's picture is drawn from: everything the scene is derived from but its names,
 * its zones, its settlements, its routes, its pieces, its flags and where its polities' names were put, none of
 * which the picture shows.
 */
export function previewKey(input: DeriveInput): string {
	const {
		entities: _,
		zones: __,
		points: ___,
		routes: ____,
		names: _____,
		faces: ______,
		typeface: _______,
		pieces: ________,
		pieceLook: _________,
		flagged: __________,
		polities = [],
		...drawn
	} = input;
	const held = polities.map(({ stand: ___________, ...polity }) => polity);
	return `${PREVIEW.version}:${inputDigest({ ...drawn, polities: held })}`;
}

/** Where a world's land lies on the page, peaks and all, inside the world; nothing while there is no land. */
function landOf(scene: Scene): Bounds | undefined {
	const { liftPerM } = scene.terrain;
	const { extent } = scene;
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const { ti, tj, cellM, heights, inland } of scene.items) {
		for (let b = SURFACE_MARGIN; b < SURFACE_MARGIN + T; b++) {
			for (let a = SURFACE_MARGIN; a < SURFACE_MARGIN + T; a++) {
				const sample = b * SURFACE_SAMPLES + a;
				if ((inland[sample] ?? 0) <= 0) continue;
				const x = (ti * T + a - SURFACE_MARGIN + HALF) * cellM;
				const y = (tj * T + b - SURFACE_MARGIN + HALF) * cellM;
				if (x < extent.minX || x > extent.maxX || y < extent.minY || y > extent.maxY) continue;
				minX = Math.min(minX, x);
				maxX = Math.max(maxX, x);
				maxY = Math.max(maxY, y);
				// High ground is drawn up the page from where it stands.
				minY = Math.min(minY, y - (heights[sample] ?? 0) * liftPerM);
			}
		}
	}
	return minX > maxX ? undefined : { minX, minY, maxX, maxY };
}

/**
 * The part of the page a world's picture shows: its land, peaks and all, with clear water
 * round it, as wide for its height as the picture, inside the world, which ends at its edge
 * whatever the map draws past it; the whole world while there is no land.
 */
export function previewBounds(scene: Scene): Bounds {
	return landFrame(scene) ?? scene.extent;
}

/**
 * The part of the page a world opens on: its land, with clear water kept on every side as its
 * picture keeps it, whatever shape that is. Nothing while there is no land.
 */
export function landInView(scene: Scene): Bounds | undefined {
	const land = landOf(scene);
	if (!land) return undefined;
	const { extent } = scene;
	const leastM = (extent.maxX - extent.minX) * PREVIEW.leastShare;
	const span = (from: number, to: number, least: number, most: number): [number, number] => {
		const size = Math.max(leastM, (to - from) / (1 - 2 * PREVIEW.marginShare));
		const middle = (from + to) / 2;
		return [Math.max(least, middle - size / 2), Math.min(most, middle + size / 2)];
	};
	const [minX, maxX] = span(land.minX, land.maxX, extent.minX, extent.maxX);
	const [minY, maxY] = span(land.minY, land.maxY, extent.minY, extent.maxY);
	return { minX, minY, maxX, maxY };
}

/** The picture of a world on its own page is at the most this many times as wide as it is tall. */
const WIDEST_PAGE_PICTURE = 2;

/**
 * The part of the page a world's own page pictures (PLAN D164): all of its land, whatever its shape, with
 * open sea added beside a land taller than it is wide, and above and below a long one. The whole world
 * while there is no land.
 */
export function pagePictureBounds(scene: Scene): Bounds {
	const { minX, minY, maxX, maxY } = landInView(scene) ?? scene.extent;
	const width = Math.max(maxX - minX, maxY - minY);
	const height = Math.max(maxY - minY, width / WIDEST_PAGE_PICTURE);
	const [middleX, middleY] = [(minX + maxX) / 2, (minY + maxY) / 2];
	return {
		minX: middleX - width / 2,
		minY: middleY - height / 2,
		maxX: middleX + width / 2,
		maxY: middleY + height / 2,
	};
}

/** The frame a world's picture puts round its land (`previewBounds`); nothing while there is no land. */
function landFrame(scene: Scene): Bounds | undefined {
	const land = landOf(scene);
	if (!land) return undefined;
	const { extent } = scene;
	const { minX, minY, maxX, maxY } = land;
	const aspect = PICTURE_FORMAT.widthPx / PICTURE_FORMAT.heightPx;
	const landWidth = Math.max(maxX - minX, (maxY - minY) * aspect);
	const width = Math.min(
		extent.maxX - extent.minX,
		(extent.maxY - extent.minY) * aspect,
		Math.max(
			(extent.maxX - extent.minX) * PREVIEW.leastShare,
			landWidth / (1 - 2 * PREVIEW.marginShare),
		),
	);
	const height = width / aspect;
	const within = (middle: number, least: number, most: number, size: number) =>
		Math.min(most - size / 2, Math.max(least + size / 2, middle));
	const centerX = within((minX + maxX) / 2, extent.minX, extent.maxX, width);
	const centerY = within((minY + maxY) / 2, extent.minY, extent.maxY, height);
	return {
		minX: centerX - width / 2,
		minY: centerY - height / 2,
		maxX: centerX + width / 2,
		maxY: centerY + height / 2,
	};
}

/** A style's colors in a scheme, as the raster takes them. */
export function previewColors(style: StylePack, scheme: ColorScheme): Record<ColorRole, Rgb> {
	const palette = style.palette[scheme];
	const channel = (hex: string, at: number) => Number.parseInt(hex.slice(at, at + 2), HEX_RADIX);
	const colors = {} as Record<ColorRole, Rgb>;
	for (const role of Object.keys(palette) as ColorRole[]) {
		const hex = palette[role];
		colors[role] = [channel(hex, 1), channel(hex, 3), channel(hex, 5)];
	}
	return colors;
}

/**
 * Draws a world's picture in every scheme, a band of rows at a time. After each band it asks
 * `goOn`, which gives the engine room for an edit and says whether the picture is still
 * wanted; once it is not, there is no picture.
 */
export async function drawPreview(
	scene: Scene,
	style: StylePack,
	goOn: () => Promise<boolean>,
): Promise<PreviewPixels | undefined> {
	const bounds = previewBounds(scene);
	const source = groundSource(scene.items, scene.sea, scene.climate);
	const { widthPx, heightPx } = PICTURE_FORMAT;
	const { bandRows } = PREVIEW;
	const pixels = {} as PreviewPixels;
	for (const scheme of PREVIEW_SCHEMES) {
		const colors = previewColors(style, scheme);
		const picture = new Uint8Array(widthPx * heightPx * CHANNELS);
		for (let from = 0; from < heightPx; from += bandRows) {
			const rows = { from, to: Math.min(heightPx, from + bandRows) };
			const band = surfaceRaster(source, scene.terrain, colors, bounds, widthPx, heightPx, rows);
			picture.set(band, from * widthPx * CHANNELS);
			if (!(await goOn())) return undefined;
		}
		pixels[scheme] = picture;
	}
	return pixels;
}

/** A picture's pixels as an image a card can show. */
export function previewImage(pixels: Uint8Array): Promise<Blob> {
	const canvas = new OffscreenCanvas(PICTURE_FORMAT.widthPx, PICTURE_FORMAT.heightPx);
	const context = canvas.getContext('2d');
	if (!context) throw new Error('2D canvas context unavailable');
	const image = new ImageData(
		new Uint8ClampedArray(pixels),
		PICTURE_FORMAT.widthPx,
		PICTURE_FORMAT.heightPx,
	);
	context.putImageData(image, 0, 0);
	return canvas.convertToBlob({ type: PICTURE_FORMAT.imageType, quality: PREVIEW.imageQuality });
}
