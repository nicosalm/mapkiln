// Colors as shaders take them.
const HEX_RADIX = 16;
const BYTE_MAX = 255;
const BYTE_BITS = 8;

/** A `#rrggbb` color as red, green and blue from 0 to 1. */
export function rgb(hex: string): [number, number, number] {
	return rgbOf(Number.parseInt(hex.slice(1), HEX_RADIX));
}

/** A color as Pixi takes it, `0xrrggbb`, as red, green and blue from 0 to 1. */
export function rgbOf(value: number): [number, number, number] {
	return [
		((value >> 16) & BYTE_MAX) / BYTE_MAX,
		((value >> 8) & BYTE_MAX) / BYTE_MAX,
		(value & BYTE_MAX) / BYTE_MAX,
	];
}

/** A color as Pixi takes it, `0xrrggbb`, and how strongly it is laid, as one number whose bytes in memory are red, green, blue and that. */
export function bytesOf(value: number, opacity: number): number {
	const red = value >> (BYTE_BITS * 2);
	const green = (value >> BYTE_BITS) & BYTE_MAX;
	const blue = value & BYTE_MAX;
	const alpha = Math.round(opacity * BYTE_MAX);
	return (
		(red | (green << BYTE_BITS) | (blue << (BYTE_BITS * 2)) | (alpha << (BYTE_BITS * 3))) >>> 0
	);
}
