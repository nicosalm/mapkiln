// The pieces' pictures before they are lit (PLAN D161): one file of the pieces package, served with
// the app and read once, by the map, by an export and by the panels that show a piece.
import { type PieceArtSet, readPieceArt } from '@map/pieces';
import url from '@map/pieces/art/pieces.bin?url';
import type { TerrainLook } from '@map/scene';

let reading: Promise<PieceArtSet> | undefined;

/** Every piece's picture, read once wherever this runs. A read that fails is tried again at the next call. */
export function pieceArt(): Promise<PieceArtSet> {
	reading ??= (async () => {
		const response = await fetch(url);
		if (!response.ok || !response.body) {
			throw new Error(`The pieces could not be read: ${response.status}`);
		}
		const inflated = response.body.pipeThrough(new DecompressionStream('deflate'));
		return readPieceArt(new Uint8Array(await new Response(inflated).arrayBuffer()));
	})().catch((error: unknown) => {
		reading = undefined;
		throw error;
	});
	return reading;
}

/** The way toward the light a style usually has, from the west: what a piece is shown in before the map says. */
export const USUAL_LIGHT: TerrainLook['light'] = { x: -0.666, y: 0.179, z: 0.724 };
