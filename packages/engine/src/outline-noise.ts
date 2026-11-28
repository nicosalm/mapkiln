// Coastline noise on a fixed world-space octave ladder: a finer-scale map adds octaves
// without moving the coarse shape. Integer-hashed noise keeps it identical in every browser.
// The edges of painted relief and cover are roughened by it too.
import type { SurfaceGenerator } from '@map/packs';
import { noise3 } from '@map/shared';

/** What of a generator shapes the noise: its octaves, how they fade, and how it is warped. */
export type NoiseSpectrum = Pick<
	SurfaceGenerator,
	'lacunarity' | 'ladderAnchorM' | 'spectralSlope' | 'warpOfWavelength'
>;

const WARP_Z_X = 101.3;
const WARP_Z_Y = 202.7;
const OCTAVE_Z_STRIDE = 17.1;
const MAX_LADDER_STEPS = 64;
/** Measured 99.5th percentile of |noise3|; maps amplitude to a near-peak displacement. */
const NOISE_PEAK = 0.63;
/**
 * Octave weight falls off as (wavelength / base)^slope. Only slopes 1 and 1.5 are supported,
 * computed without pow (r or r·√r) so results stay bit-identical across engines.
 */
function spectralWeight(ratio: number, slope: SurfaceGenerator['spectralSlope']): number {
	return slope === 1 ? ratio : ratio * Math.sqrt(ratio);
}

/** Squared weights form a geometric series with ratio lacunarity^(-2·slope). */
function spectralSpread(lacunarity: number, slope: SurfaceGenerator['spectralSlope']): number {
	const ratio = slope === 1 ? lacunarity * lacunarity : lacunarity * lacunarity * lacunarity;
	return Math.sqrt(1 / (1 - 1 / ratio));
}

export function octaveLadder(
	generator: Pick<NoiseSpectrum, 'lacunarity' | 'ladderAnchorM'>,
	finestM: number,
	coarsestM: number,
): number[] {
	const ladder: number[] = [];
	let wavelength = generator.ladderAnchorM;
	for (
		let step = 0;
		step < MAX_LADDER_STEPS && wavelength <= coarsestM * generator.lacunarity;
		step++
	) {
		if (wavelength >= finestM) ladder.push(wavelength);
		wavelength *= generator.lacunarity;
	}
	return ladder;
}

/** Fractal noise in roughly [-1, 1] at a world point, with features up to `baseWavelength`. */
export function coastNoise(
	x: number,
	y: number,
	baseWavelength: number,
	ladder: readonly number[],
	generator: NoiseSpectrum,
	seed: number,
): number {
	const warp = generator.warpOfWavelength * baseWavelength;
	const wx = x + warp * noise3(x / baseWavelength, y / baseWavelength, WARP_Z_X, seed);
	const wy = y + warp * noise3(x / baseWavelength, y / baseWavelength, WARP_Z_Y, seed);
	let sum = 0;
	for (let octave = 0; octave < ladder.length; octave++) {
		const wavelength = ladder[octave] ?? 0;
		if (wavelength > baseWavelength * generator.lacunarity) break;
		const taper = Math.min(
			1,
			Math.max(0, (baseWavelength - wavelength) / (wavelength * (generator.lacunarity - 1))),
		);
		const weight = spectralWeight(wavelength / baseWavelength, generator.spectralSlope) * taper;
		if (weight > 0) {
			sum +=
				weight * noise3(wx / wavelength, wy / wavelength, octave * OCTAVE_Z_STRIDE, seed + octave);
		}
	}
	// A constant normalizer keeps coarse octaves identical when finer ones are added.
	return sum / (NOISE_PEAK * spectralSpread(generator.lacunarity, generator.spectralSlope));
}
