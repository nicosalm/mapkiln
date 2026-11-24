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

export function toUnit(hash: number): number {
	return (hash >>> 0) / UINT32_RANGE;
}

const FNV_OFFSET_A = 0x811c9dc5;
const FNV_OFFSET_B = 0x9747b28c;
const FNV_PRIME = 0x01000193;

const double = new Float64Array(1);
const doubleHalves = new Int32Array(double.buffer);

/** Order-sensitive 64-bit fingerprint (two 32-bit FNV-1a streams) of integers, numbers and strings. */
export class Fingerprint {
	private a = FNV_OFFSET_A;
	private b = FNV_OFFSET_B;

	add(value: number): this {
		const v = value | 0;
		this.a = Math.imul(this.a ^ v, FNV_PRIME);
		this.b = Math.imul(this.b ^ mix32(v), FNV_PRIME);
		return this;
	}

	/** Every bit of a number, where `add` keeps only its low 32 as an integer. */
	addNumber(value: number): this {
		double[0] = value;
		return this.add(doubleHalves[0] ?? 0).add(doubleHalves[1] ?? 0);
	}

	addString(text: string): this {
		this.add(text.length);
		for (let i = 0; i < text.length; i++) this.add(text.charCodeAt(i));
		return this;
	}

	digest(): string {
		return `${(this.a >>> 0).toString(16)}:${(this.b >>> 0).toString(16)}`;
	}
}

/** A 32-bit hash of a string, for deriving independent seeds from names. */
export function hashString(text: string, seed: number): number {
	let h = mix32(seed);
	for (let i = 0; i < text.length; i++) h = mix32(h ^ text.charCodeAt(i));
	return h;
}
