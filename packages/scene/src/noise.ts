// The surface's texture: one small lattice of random values, read smoothly between its points
// and in layers of finer and finer detail. The print's grain, the patches of wetter and drier
// ground and the wander of the water's bands all come from it. Export reads it here; the
// screen reads the very same values as a texture, so the two draw the same speck in the same
// place.

/**
 * How the lattice is made and read. The screen's shader is written from this same table, and
 * its texture is `noiseLattice()`.
 */
export const NOISE = {
	/**
	 * The lattice repeats after this many points each way: a power of two, and far more than
	 * a view shows at any size where the repeat could be seen.
	 */
	period: 256,
	seed: 0x68bc21eb,
	hashX: 0x9e3779b1,
	hashY: 0x85ebca77,
	mixA: 0x7feb352d,
	mixB: 0x846ca68b,
	/**
	 * Each layer of detail is this many times finer than the one before, and as strong: the
	 * finest layer the pixels can show is always there, so the texture reads as grit at every
	 * magnification and never only as soft cloud.
	 */
	finer: 4,
	/** Layers are read this many points apart, so no two line up. */
	layerApart: 37.3,
	/**
	 * A layer finer than the pixels cannot be drawn: it is at full strength while a pixel spans
	 * up to `fadeFrom - fadeRange` of its points, and gone where one spans `fadeFrom`.
	 */
	fadeFrom: 0.8,
	fadeRange: 0.4,
	/** How far one layer typically changes across one of its own points. */
	slope: 1.2,
	/**
	 * Layers of detail in the print's grain, and in the slower patches and wander. Each layer
	 * is one more read of the lattice for every pixel drawn, so there are no more than show.
	 */
	grainLayers: 3,
	patchLayers: 2,
	/** Where each use reads the lattice, in points from its origin: none lines up with another. */
	grainAt: 0,
	waterAt: 173.1,
	iceAt: 61.9,
} as const;

const BYTE_MAX = 255;
const BYTE_BITS = 8;
const WORD_BITS = 32;
const WRAP = NOISE.period - 1;

let lattice: Uint8Array | undefined;

/**
 * The lattice's values, a byte each, row by row: `NOISE.period` points each way. Integer
 * hashing only, so every engine makes the same bytes.
 */
export function noiseLattice(): Uint8Array {
	if (lattice) return lattice;
	const { period } = NOISE;
	lattice = new Uint8Array(period * period);
	for (let j = 0; j < period; j++) {
		for (let i = 0; i < period; i++) {
			let h = Math.imul(i, NOISE.hashX) ^ Math.imul(j, NOISE.hashY) ^ NOISE.seed;
			h ^= h >>> 16;
			h = Math.imul(h, NOISE.mixA);
			h ^= h >>> 15;
			h = Math.imul(h, NOISE.mixB);
			h ^= h >>> 16;
			lattice[j * period + i] = h >>> (WORD_BITS - BYTE_BITS);
		}
	}
	return lattice;
}

/** The lattice at a point between its points, from 0 to 1: level at each point, smooth between. */
export function latticeAt(x: number, y: number): number {
	const values = noiseLattice();
	const i = Math.floor(x);
	const j = Math.floor(y);
	const fx = x - i;
	const fy = y - j;
	const u = fx * fx * (3 - 2 * fx);
	const v = fy * fy * (3 - 2 * fy);
	const west = i & WRAP;
	const east = (i + 1) & WRAP;
	const north = (j & WRAP) * NOISE.period;
	const south = ((j + 1) & WRAP) * NOISE.period;
	const a = values[north + west] ?? 0;
	const b = values[north + east] ?? 0;
	const c = values[south + west] ?? 0;
	const d = values[south + east] ?? 0;
	const top = a + (b - a) * u;
	return (top + (c + (d - c) * u - top) * v) / BYTE_MAX;
}

/**
 * How strongly each layer shows where a pixel spans `pixel` lattice points: a layer too fine
 * for the pixels fades out, so nothing shimmers when the map is seen small, and however many
 * layers show, together they vary as much as one alone does, so the texture is as strong at
 * every magnification. The same for every pixel of a picture: the screen works it out once a
 * frame.
 */
export function layerWeights(pixel: number, layers: number): number[] {
	const weights: number[] = [];
	let shown = 0;
	let scale = 1;
	for (let layer = 0; layer < layers; layer++) {
		const fade = Math.min(1, Math.max(0, (NOISE.fadeFrom - pixel * scale) / NOISE.fadeRange));
		weights.push(fade);
		shown += fade * fade;
		scale *= NOISE.finer;
	}
	// Layers that vary independently add up as the root of their squares.
	const whole = shown > 1 ? Math.sqrt(shown) : 1;
	return weights.map((weight) => weight / whole);
}

/**
 * How far layered noise typically changes across one lattice point of its coarsest layer:
 * what tells how wide a step drawn where the noise crosses a level must be.
 */
export function layerSlope(pixel: number, layers: number): number {
	let slope = 0;
	let scale = 1;
	for (const weight of layerWeights(pixel, layers)) {
		slope += weight * scale * NOISE.slope;
		scale *= NOISE.finer;
	}
	return slope;
}

/**
 * The weights last worked out, by layer count, the latest first: a picture asks for the same few
 * at every pixel, one for each texture read at its own size.
 */
const lastWeights = new Map<number, { pixel: number; weights: number[] }[]>();
/** How many sizes of texture a picture reads with the same layer count, at most, without working weights out again. */
const WEIGHTS_KEPT = 8;

function weightsFor(pixel: number, layers: number): number[] {
	let kept = lastWeights.get(layers);
	if (!kept) {
		kept = [];
		lastWeights.set(layers, kept);
	}
	for (let k = 0; k < kept.length; k++) {
		const entry = kept[k];
		if (entry?.pixel === pixel) return entry.weights;
	}
	const weights = layerWeights(pixel, layers);
	kept.unshift({ pixel, weights });
	if (kept.length > WEIGHTS_KEPT) kept.pop();
	return weights;
}

/**
 * Layered noise at a point given in lattice points, about -1 to 1: `layers` of detail, each
 * finer than the last. `pixel` is the size of a pixel in the same points.
 */
export function layeredNoise(x: number, y: number, pixel: number, layers: number): number {
	const weights = weightsFor(pixel, layers);
	let total = 0;
	let scale = 1;
	for (let layer = 0; layer < layers; layer++) {
		const weight = weights[layer] ?? 0;
		if (weight > 0) {
			const apart = layer * NOISE.layerApart;
			total += weight * (2 * latticeAt(x * scale + apart, y * scale + apart) - 1);
		}
		scale *= NOISE.finer;
	}
	return total;
}
