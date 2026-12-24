// The pieces' pictures before they are lit (PLAN D161): for each pixel which way the piece faces,
// how much of the sky it sees, how near it lies and what part of the piece it is. They are baked
// once from the solids (`bake.ts`) into one small file, which the app reads as it reads its faces.
import { strFromU8, unzlibSync } from 'fflate';
import { PICTURE, SILHOUETTE } from './camera';

/** One piece's picture, `PICTURE.sidePx` a side: a byte to a pixel in each. */
export interface PieceArt {
	/** How much of the pixel the piece covers. */
	cover: Uint8Array;
	/** Which way its surface faces, east and up: from -1 to 1, as 1 to 255. */
	east: Uint8Array;
	up: Uint8Array;
	/** How much of the sky it sees: low in a crease. */
	open: Uint8Array;
	/** How near it lies along the way the camera looks. */
	near: Uint8Array;
	part: Uint8Array;
	/** The piece's silhouette seen level from the front, `SILHOUETTE.sidePx` a side: what its shadow is cast by. */
	silhouette: Uint8Array;
}

/** The planes of a picture, in the order the file keeps them. */
export const PLANES = ['cover', 'east', 'up', 'open', 'near', 'part'] as const;

/** Every piece's picture, by `artKey`. */
export type PieceArtSet = ReadonlyMap<string, PieceArt>;

export const artKey = (shape: string, look: string) => `${look}/${shape}`;

const PLANE_BYTES = PICTURE.sidePx ** 2;
const SILHOUETTE_BYTES = SILHOUETTE.sidePx ** 2;
export const PICTURE_BYTES = PLANES.length * PLANE_BYTES + SILHOUETTE_BYTES;
/** The file opens with how long its list of keys is, in this many bytes. */
export const HEAD_BYTES = 4;

/** Reads the file `bake.ts` writes. Each byte in it is what it adds to the one before it in its row. */
export function readPieceArt(file: Uint8Array): PieceArtSet {
	const bytes = unzlibSync(file);
	const listed = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
	const keys = JSON.parse(strFromU8(bytes.subarray(HEAD_BYTES, HEAD_BYTES + listed))) as string[];
	let at = HEAD_BYTES + listed;
	const next = (length: number, side: number) => {
		const plane = bytes.slice(at, at + length);
		at += length;
		for (let i = 0; i < length; i++) {
			if (i % side !== 0) plane[i] = (plane[i] ?? 0) + (plane[i - 1] ?? 0);
		}
		return plane;
	};
	return new Map(
		keys.map((key) => {
			const planes = Object.fromEntries(
				PLANES.map((name) => [name, next(PLANE_BYTES, PICTURE.sidePx)]),
			) as Record<(typeof PLANES)[number], Uint8Array>;
			return [key, { ...planes, silhouette: next(SILHOUETTE_BYTES, SILHOUETTE.sidePx) }];
		}),
	);
}
