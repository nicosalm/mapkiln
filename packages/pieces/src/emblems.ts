// What each token bears, for the bake. A leader, an army, a fleet, an enemy and a monster bear a
// flag's own symbol in its small size, so that a token and a flag are drawn by one hand; a flag has
// no pawn, so a traveler and a party bear the pawn the figures are turned from.
import { FLAG_SYMBOL_PIXELS, type PackedPixels } from '@map/packs/flag-symbol-pixels';
import type { EmblemRows } from './counter.ts';
import { FLAT, type Flat } from './solids.ts';

/** The flag symbol each shape's token bears. */
const SYMBOL: Readonly<Record<string, string>> = {
	king: 'crown',
	knight: 'horse',
	ship: 'ship',
	skull: 'skull',
	dragon: 'dragon',
};

/** How a flag's symbols are packed: two bits to a pixel, four pixels to a byte from its low end. */
const PACKED = { pixels: '.#o', bits: 2, perByte: 4, mask: 3 } as const;

function unpacked([width, height, pixels]: PackedPixels): EmblemRows {
	const bytes = Buffer.from(pixels, 'base64');
	return Array.from({ length: height }, (_, y) =>
		Array.from({ length: width }, (_, x) => {
			const at = y * width + x;
			const byte = bytes[Math.floor(at / PACKED.perByte)] ?? 0;
			return PACKED.pixels[(byte >> ((at % PACKED.perByte) * PACKED.bits)) & PACKED.mask];
		}).join(''),
	);
}

/** A drawn emblem is as tall as a flag's small symbols are, in pixels. */
const HEIGHT_PX = 25;
/** A flat figure lies within this far of the origin, and is looked for in steps this fine. */
const REACH = 2;
const FIND_STEP = 0.004;

/** A flat figure as pixels, `HEIGHT_PX` tall. It stands on the origin, the same to its left as to its right. */
function drawn(figure: Flat): EmblemRows {
	let [half, low, high] = [0, REACH, -REACH];
	for (let y = -REACH; y <= REACH; y += FIND_STEP) {
		for (let x = 0; x <= REACH; x += FIND_STEP) {
			if (figure(x, y) > 0) continue;
			[half, low, high] = [Math.max(half, x), Math.min(low, y), Math.max(high, y)];
		}
	}
	const pixel = (high - low) / HEIGHT_PX;
	// An odd width, so that its middle lies on a pixel.
	const width = Math.ceil((2 * half) / pixel) | 1;
	return Array.from({ length: HEIGHT_PX }, (_, row) =>
		Array.from({ length: width }, (_, column) => {
			const x = (column + 0.5 - width / 2) * pixel;
			const y = high - (row + 0.5) * pixel;
			return figure(x, y) <= 0 ? '#' : '.';
		}).join(''),
	);
}

/** The emblem a shape's token bears. */
export function emblemOf(shape: string): EmblemRows {
	const symbol = SYMBOL[shape];
	if (!symbol) {
		const figure = FLAT[shape];
		if (!figure) throw new Error(`No emblem for a ${shape}`);
		return drawn(figure);
	}
	const packed = FLAG_SYMBOL_PIXELS[symbol];
	if (!packed) throw new Error(`No flag symbol called ${symbol}`);
	return unpacked(packed.small);
}
