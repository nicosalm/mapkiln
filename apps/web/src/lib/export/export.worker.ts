// Exports are drawn here, off the page's thread, in several of these at once: an image's
// surface a band of rows at a time, and an SVG document's a few of its pieces at a time.
import { pieceToSvg, type SurfacePiece } from '@map/export-svg';
import {
	type Bounds,
	type ClimateField,
	type ColorRole,
	groundSource,
	type HeightSource,
	type Rgb,
	type SeaField,
	type SurfaceTile,
	surfaceRaster,
	type TerrainLook,
} from '@map/scene';
import { expose, transfer } from 'comlink';

/** What a surface is drawn from: its ground, and the colors it is drawn in. */
export interface SurfaceSource {
	tiles: SurfaceTile[];
	sea?: SeaField;
	climate?: ClimateField;
	terrain: TerrainLook;
	colors: Record<ColorRole, Rgb>;
}

/** Where an image's surface is drawn, and how large. */
export interface SurfaceFrame {
	bounds: Bounds;
	width: number;
	height: number;
}

let drawing: { source: SurfaceSource; ground: HeightSource } | undefined;

function drawn(): { source: SurfaceSource; ground: HeightSource } {
	if (!drawing) throw new Error('No surface to draw from');
	return drawing;
}

const api = {
	/** Answers once the worker's code has loaded, so it can be fetched ahead of an export. */
	ready: () => true,
	/** Takes the surface what is asked for next is drawn from. */
	surface: (source: SurfaceSource) => {
		drawing = { source, ground: groundSource(source.tiles, source.sea, source.climate) };
	},
	/** An image's rows `from` to `to`, RGBA, row by row from the top. */
	band: ({ bounds, width, height }: SurfaceFrame, from: number, to: number): Uint8Array => {
		const { source, ground } = drawn();
		const pixels = surfaceRaster(ground, source.terrain, source.colors, bounds, width, height, {
			from,
			to,
		});
		return transfer(pixels, [pixels.buffer]);
	},
	/** Pieces of an SVG document's surface, each an embedded image, in the order given. */
	pieces: (pieces: SurfacePiece[]): string[] => {
		const { source, ground } = drawn();
		return pieces.map((piece) => pieceToSvg(piece, ground, source.terrain, source.colors));
	},
};

export type ExportApi = typeof api;

expose(api);
