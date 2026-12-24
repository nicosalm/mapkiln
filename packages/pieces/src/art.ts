// The pieces' pictures before they are lit (PLAN D161): for each pixel which way the piece faces,
// how much of the sky it sees, how near it lies and what part of the piece it is. They are baked
// once from the solids (`bake.ts`) into one small file, which the app reads as it reads its faces.
import { strFromU8 } from 'fflate';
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
export interface PieceArtSet {
	readonly keys: readonly string[];
	get(key: string): PieceArt | undefined;
}

export const artKey = (shape: string, look: string) => `${look}/${shape}`;

const PLANE_BYTES = PICTURE.sidePx ** 2;
const SILHOUETTE_BYTES = SILHOUETTE.sidePx ** 2;
export const PICTURE_BYTES = PLANES.length * PLANE_BYTES + SILHOUETTE_BYTES;
/** The file opens with how long its list of keys is, in this many bytes. */
export const HEAD_BYTES = 4;

/** The pictures of a file, each made ready when it is first asked for: a map shows few of them. */
class PieceArtFile implements PieceArtSet {
	readonly #ready = new Map<string, PieceArt>();

	constructor(
		readonly keys: readonly string[],
		/** The file from its first picture on. */
		private readonly bytes: Uint8Array,
	) {}

	get(key: string): PieceArt | undefined {
		const ready = this.#ready.get(key);
		if (ready) return ready;
		const index = this.keys.indexOf(key);
		if (index < 0) return undefined;
		const art = this.#read(index * PICTURE_BYTES);
		this.#ready.set(key, art);
		return art;
	}

	#read(from: number): PieceArt {
		const planes = Object.fromEntries(
			PLANES.map((name, plane) => [name, this.#plane(from + plane * PLANE_BYTES, PICTURE.sidePx)]),
		) as Record<(typeof PLANES)[number], Uint8Array>;
		const silhouette = this.#plane(from + PLANES.length * PLANE_BYTES, SILHOUETTE.sidePx);
		return { ...planes, silhouette };
	}

	/** A plane as it was baked: the file keeps each byte as what it adds to the one before it in its row. */
	#plane(from: number, side: number): Uint8Array {
		const plane = new Uint8Array(side * side);
		for (let row = 0; row < side; row++) {
			let value = 0;
			for (let at = row * side; at < (row + 1) * side; at++) {
				value += this.bytes[from + at] as number;
				plane[at] = value;
			}
		}
		return plane;
	}
}

/** Reads the file `bake.ts` writes, inflated by whoever fetched it: a browser does that off the page's thread. */
export function readPieceArt(inflated: Uint8Array): PieceArtSet {
	const listed = new DataView(inflated.buffer, inflated.byteOffset).getUint32(0);
	const pictures = HEAD_BYTES + listed;
	const keys = JSON.parse(strFromU8(inflated.subarray(HEAD_BYTES, pictures))) as string[];
	return new PieceArtFile(keys, inflated.subarray(pictures));
}
