// Export backend: a scene as SVG. The surface is embedded as images drawn by the same
// arithmetic the screen's shader runs: the open sea as one coarse image, then the tiles of
// land and coast over it.
import {
	type Bounds,
	type ColorRole,
	groundSource,
	type Rgb,
	type Scene,
	SURFACE_TILE_CELLS,
	surfaceRaster,
} from '@map/scene';
import { base64, encodePng } from './png';

export type ResolvedPalette = Record<ColorRole, string>;

const BYTE_MAX = 255;
const HEX_RADIX = 16;
const MM_PER_INCH = 25.4;
/** The surface is embedded at this resolution unless the caller asks otherwise. */
const DEFAULT_SURFACE_PIXELS_PER_MM = 10;
/** The open sea is smooth: this many pixels across each cell of the sea floor show all of it. */
const SEA_PIXELS_PER_CELL = 2;

export interface SvgOptions {
	/** Resolution of the surface on paper. */
	surfacePixelsPerMm?: number;
}

function rgb(hex: string): Rgb {
	const value = Number.parseInt(hex.slice(1), HEX_RADIX);
	return [(value >> 16) & BYTE_MAX, (value >> 8) & BYTE_MAX, value & BYTE_MAX];
}

function image(id: string, bounds: Bounds, width: number, height: number, pixels: Uint8Array) {
	const href = `data:image/png;base64,${base64(encodePng(width, height, pixels))}`;
	return `<image data-id="${id}" x="${bounds.minX}" y="${bounds.minY}" width="${bounds.maxX - bounds.minX}" height="${bounds.maxY - bounds.minY}" preserveAspectRatio="none" href="${href}"/>`;
}

/**
 * The surface as embedded images: the sea floor's whole extent as one, then one per tile of
 * the page. Lifted ground shows north of where it lies, so the tiles north of each tile are
 * drawn as far as its ground can reach.
 */
function surfaceToSvg(scene: Scene, palette: ResolvedPalette, pixelsPerMm: number): string {
	const look = scene.terrain;
	const [first] = scene.items;
	if (!first) return '';
	const source = groundSource(scene.items, scene.sea, scene.moisture);
	const tileM = first.cellM * SURFACE_TILE_CELLS;
	const colors = Object.fromEntries(
		Object.entries(palette).map(([role, hex]) => [role, rgb(hex)]),
	) as Record<ColorRole, Rgb>;
	const images: string[] = [];
	if (scene.sea) {
		const { cellM, originI, originJ, width, height } = scene.sea;
		const bounds = {
			minX: originI * cellM,
			minY: originJ * cellM,
			maxX: (originI + width) * cellM,
			maxY: (originJ + height) * cellM,
		};
		const w = width * SEA_PIXELS_PER_CELL;
		const h = height * SEA_PIXELS_PER_CELL;
		images.push(image('sea', bounds, w, h, surfaceRaster(source, look, colors, bounds, w, h)));
	}
	const size = Math.max(1, Math.round((tileM / scene.metersPerMm) * pixelsPerMm));
	const tiles = new Map<string, [number, number]>();
	for (const { ti, tj, maxHeightM } of scene.items) {
		const rowsNorth = Math.ceil((maxHeightM * look.liftPerM) / tileM);
		for (let north = 0; north <= rowsNorth; north++)
			tiles.set(`${ti},${tj - north}`, [ti, tj - north]);
	}
	const ordered = [...tiles.values()].sort(([ai, aj], [bi, bj]) => aj - bj || ai - bi);
	for (const [ti, tj] of ordered) {
		const bounds = {
			minX: ti * tileM,
			minY: tj * tileM,
			maxX: (ti + 1) * tileM,
			maxY: (tj + 1) * tileM,
		};
		const pixels = surfaceRaster(source, look, colors, bounds, size, size);
		images.push(image(`surface/${ti},${tj}`, bounds, size, size, pixels));
	}
	return images.join('');
}

/** Serializes a scene as SVG at its design scale (1 user unit = 1 world meter). */
export function sceneToSvg(
	scene: Scene,
	palette: ResolvedPalette,
	options: SvgOptions = {},
): string {
	const { minX, minY, maxX, maxY } = scene.extent;
	const widthMm = (maxX - minX) / scene.metersPerMm;
	const heightMm = (maxY - minY) / scene.metersPerMm;
	const surface = surfaceToSvg(
		scene,
		palette,
		options.surfacePixelsPerMm ?? DEFAULT_SURFACE_PIXELS_PER_MM,
	);
	// Beyond the surface's tiles lies open water.
	const background = `<rect x="${minX}" y="${minY}" width="${maxX - minX}" height="${maxY - minY}" fill="${palette[scene.terrain.water.deep]}"/>`;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${widthMm}mm" height="${heightMm}mm" viewBox="${minX} ${minY} ${maxX - minX} ${maxY - minY}">${background}${surface}</svg>`;
}

export function pixelsForMm(mm: number, dpi: number): number {
	return (mm / MM_PER_INCH) * dpi;
}
