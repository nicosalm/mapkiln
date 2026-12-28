// The pieces' pictures before they are given a color (PLAN D161): a tone to each pixel (`tones.ts`).
// They are baked once (`bake.ts`) into one small file, which the app reads as it reads its faces.
import { strFromU8 } from 'fflate';
import { PICTURE } from './camera';

/** One piece's picture, `PICTURE.gridPx` a side: a tone to a pixel, row by row. */
export interface PieceArt {
	tones: Uint8Array;
}

/** Every piece's picture, by `artKey`. */
export interface PieceArtSet {
	readonly keys: readonly string[];
	get(key: string): PieceArt | undefined;
}

export const artKey = (shape: string, look: string) => `${look}/${shape}`;

export const PICTURE_BYTES = PICTURE.gridPx ** 2;
/** The file opens with how long its list of keys is, in this many bytes. */
export const HEAD_BYTES = 4;

/** Reads the file `bake.ts` writes, inflated by whoever fetched it: a browser does that off the page's thread. */
export function readPieceArt(inflated: Uint8Array): PieceArtSet {
	const listed = new DataView(inflated.buffer, inflated.byteOffset).getUint32(0);
	const pictures = HEAD_BYTES + listed;
	const keys = JSON.parse(strFromU8(inflated.subarray(HEAD_BYTES, pictures))) as string[];
	const art = new Map(
		keys.map((key, index) => {
			const from = pictures + index * PICTURE_BYTES;
			return [key, { tones: inflated.subarray(from, from + PICTURE_BYTES) }] as const;
		}),
	);
	return { keys, get: (key) => art.get(key) };
}
