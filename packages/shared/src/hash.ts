// Integer-only mixing (Math.imul, shifts, xor) is bit-identical across JS engines,
// which the determinism rules require; transcendental Math functions are not.

const MIX_MULTIPLIER_A = 0x7feb352d;
const MIX_MULTIPLIER_B = 0x846ca68b;
const SHIFT_A = 16;
const SHIFT_B = 15;
const UINT32_RANGE = 2 ** 32;

export function mix32(value: number): number {
	let x = value | 0;
	x ^= x >>> SHIFT_A;
	x = Math.imul(x, MIX_MULTIPLIER_A);
	x ^= x >>> SHIFT_B;
	x = Math.imul(x, MIX_MULTIPLIER_B);
	x ^= x >>> SHIFT_A;
	return x >>> 0;
}

export function hash2(x: number, y: number, seed: number): number {
	return mix32(seed ^ mix32(x ^ mix32(y)));
}

export function hash3(x: number, y: number, z: number, seed: number): number {
	return mix32(seed ^ mix32(x ^ mix32(y ^ mix32(z))));
}

export function toUnit(hash: number): number {
	return (hash >>> 0) / UINT32_RANGE;
}
