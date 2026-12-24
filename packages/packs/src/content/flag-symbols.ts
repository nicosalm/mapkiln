// A flag's symbols as rows of pixels. Loaded apart (`@map/packs/flag-symbols`), so that only a page
// that shows a flag reads them.
import type { FlagSymbolArt, SymbolRows } from '@map/scene';
import { fromBase64 } from '@map/shared';
import { FLAG_SYMBOL_PIXELS, type PackedPixels } from './flag-symbol-pixels';

const PIXELS = '.#o';
const BITS = 2;
const PER_BYTE = 4;
const MASK = 3;

function rowsOf([width, height, pixels]: PackedPixels): SymbolRows {
	const bytes = fromBase64(pixels);
	return Array.from({ length: height }, (_, y) =>
		Array.from({ length: width }, (_, x) => {
			const at = y * width + x;
			const byte = bytes[Math.floor(at / PER_BYTE)] ?? 0;
			return PIXELS[(byte >> ((at % PER_BYTE) * BITS)) & MASK];
		}).join(''),
	);
}

const read = new Map<string, FlagSymbolArt>();

/** A symbol's pixels by its id, unpacked once; none for one this app does not have. */
export function flagSymbolArt(id: string): FlagSymbolArt | undefined {
	const packed = Object.hasOwn(FLAG_SYMBOL_PIXELS, id) ? FLAG_SYMBOL_PIXELS[id] : undefined;
	if (!packed) return undefined;
	let art = read.get(id);
	if (!art) {
		art = { large: rowsOf(packed.large), small: rowsOf(packed.small) };
		read.set(id, art);
	}
	return art;
}
