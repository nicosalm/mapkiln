// Colors as shaders take them.
const HEX_RADIX = 16;
const BYTE_MAX = 255;

/** A `#rrggbb` color as red, green and blue from 0 to 1. */
export function rgb(hex: string): [number, number, number] {
	const value = Number.parseInt(hex.slice(1), HEX_RADIX);
	return [
		((value >> 16) & BYTE_MAX) / BYTE_MAX,
		((value >> 8) & BYTE_MAX) / BYTE_MAX,
		(value & BYTE_MAX) / BYTE_MAX,
	];
}
