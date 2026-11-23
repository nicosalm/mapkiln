// Gradient noise built only from integer hashing, table lookups and arithmetic, so results
// are identical in every engine. Sampled in 3D so a sphere surface can reuse it later.
import { mix32 } from './hash';

// Twelve cube-edge gradients (x, y, z triples), the classic improved-Perlin set.
const GRADIENTS = [
	1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1,
	0, 1, -1, 0, -1, -1,
];
const GRADIENT_COUNT = GRADIENTS.length / 3;
const FADE_A = 6;
const FADE_B = 15;
const FADE_C = 10;
/**
 * Lattice period of the permutation table. Large enough that the finest coastline octave
 * repeats only every several thousand wavelengths, far beyond any map.
 */
const TABLE_SIZE = 4096;
const TABLE_MASK = TABLE_SIZE - 1;

const tables = new Map<number, Uint16Array>();
let lastSeed: number | undefined;
let lastTable: Uint16Array | undefined;

/** Seeded permutation, doubled so lookups never need a second wrap. Built with integer math only. */
function permutation(seed: number): Uint16Array {
	if (seed === lastSeed && lastTable) return lastTable;
	const cached = tables.get(seed);
	if (cached) {
		lastSeed = seed;
		lastTable = cached;
		return cached;
	}
	const order = new Uint16Array(TABLE_SIZE);
	for (let i = 0; i < TABLE_SIZE; i++) order[i] = i;
	for (let i = TABLE_SIZE - 1; i > 0; i--) {
		const j = mix32(seed ^ mix32(i)) % (i + 1);
		const swap = order[i] ?? 0;
		order[i] = order[j] ?? 0;
		order[j] = swap;
	}
	const table = new Uint16Array(TABLE_SIZE * 2);
	table.set(order);
	table.set(order, TABLE_SIZE);
	tables.set(seed, table);
	lastSeed = seed;
	lastTable = table;
	return table;
}

function fade(t: number): number {
	return t * t * t * (t * (t * FADE_A - FADE_B) + FADE_C);
}

function lerp(a: number, b: number, t: number): number {
	return a + (b - a) * t;
}

function corner(
	table: Uint16Array,
	ix: number,
	iy: number,
	iz: number,
	dx: number,
	dy: number,
	dz: number,
): number {
	const h =
		table[
			((table[((table[ix & TABLE_MASK] ?? 0) + (iy & TABLE_MASK)) & TABLE_MASK] ?? 0) +
				(iz & TABLE_MASK)) &
				TABLE_MASK
		] ?? 0;
	const g = (h % GRADIENT_COUNT) * 3;
	return (GRADIENTS[g] ?? 0) * dx + (GRADIENTS[g + 1] ?? 0) * dy + (GRADIENTS[g + 2] ?? 0) * dz;
}

/** Gradient noise in roughly [-1, 1]. */
export function noise3(x: number, y: number, z: number, seed: number): number {
	const table = permutation(seed);
	const ix = Math.floor(x);
	const iy = Math.floor(y);
	const iz = Math.floor(z);
	const fx = x - ix;
	const fy = y - iy;
	const fz = z - iz;
	const u = fade(fx);
	const v = fade(fy);
	const w = fade(fz);

	const x00 = lerp(
		corner(table, ix, iy, iz, fx, fy, fz),
		corner(table, ix + 1, iy, iz, fx - 1, fy, fz),
		u,
	);
	const x10 = lerp(
		corner(table, ix, iy + 1, iz, fx, fy - 1, fz),
		corner(table, ix + 1, iy + 1, iz, fx - 1, fy - 1, fz),
		u,
	);
	const x01 = lerp(
		corner(table, ix, iy, iz + 1, fx, fy, fz - 1),
		corner(table, ix + 1, iy, iz + 1, fx - 1, fy, fz - 1),
		u,
	);
	const x11 = lerp(
		corner(table, ix, iy + 1, iz + 1, fx, fy - 1, fz - 1),
		corner(table, ix + 1, iy + 1, iz + 1, fx - 1, fy - 1, fz - 1),
		u,
	);
	return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}

export interface FbmOptions {
	octaves: number;
	lacunarity: number;
	gain: number;
}

/** Fractal sum of noise octaves, normalized to roughly [-1, 1]. */
export function fbm3(
	x: number,
	y: number,
	z: number,
	seed: number,
	{ octaves, lacunarity, gain }: FbmOptions,
): number {
	let sum = 0;
	let norm = 0;
	let amplitude = 1;
	let frequency = 1;
	for (let octave = 0; octave < octaves; octave++) {
		sum += amplitude * noise3(x * frequency, y * frequency, z * frequency, seed + octave);
		norm += amplitude;
		amplitude *= gain;
		frequency *= lacunarity;
	}
	return norm === 0 ? 0 : sum / norm;
}
