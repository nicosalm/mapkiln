// The land's climate as the scene carries it (PLAN D66): how wet it is, from the rain, and
// how warm, from where on its planet the map lies. Warmth at sea level belongs to the place
// and the climate's settings, not to the ground: it is kept while the grid stays where it is,
// and the cooling of high ground is left to whoever draws, who knows each point's height.
import type { ClimateGenerator } from '@map/packs';
import type { Bounds, ClimateField, CoarseGrid } from '@map/scene';
import { cosSin, Fingerprint, hashString, noise3 } from '@map/shared';
import type { WorldFrame } from '../geometry';
import { clamp01 } from '../math';
import type { Moisture } from './moisture';

const HALF = 0.5;
const DEGREES_PER_TURN = 360;
const FULL_TURN = Math.PI * 2;
const METERS_PER_KM = 1000;
const WARMTH_Z = 58.6;

export interface ClimateInput {
	/** How wet the land is: the climate lies on its grid. */
	moisture: Moisture;
	generator: ClimateGenerator;
	/** The world's bounds: latitude runs from its north edge to its south. */
	extent: Bounds;
	frame: WorldFrame;
	metersPerMm: number;
}

/** The climate as last put together, and the warmth it was put together with. */
export class ClimateCache {
	warmth?: { of: string; at: Float32Array; key: string };
	last?: { moisture: Moisture; warmth: Float32Array; coolingPerM: number; climate: ClimateField };
}

/**
 * How warm it is at sea level at a latitude: 1 at the equator, 0 at either pole, falling as
 * the sun stands lower. The same either side of the equator, and either side of a pole.
 */
export function warmthAtLatitude(latitudeDeg: number): number {
	const [cos] = cosSin((latitudeDeg / DEGREES_PER_TURN) * FULL_TURN);
	return cos * cos;
}

/** Turns of the wet and dry belts from the equator to a pole and back: three wet, three dry. */
const BELTS_PER_HALF_TURN = 6;

/**
 * How much rain a latitude gets for the same air: more than its share (above 1) at the
 * equator and around 60 degrees, less in the dry belts around 30 and toward the poles.
 */
export function rainBeltAt(latitudeDeg: number, strength: number): number {
	const [cos] = cosSin(((BELTS_PER_HALF_TURN * latitudeDeg) / DEGREES_PER_TURN) * FULL_TURN);
	return 1 + strength * cos;
}

/** The latitude of a point of the map, in degrees: north is up the page, toward smaller y. */
export function latitudeAt(y: number, generator: ClimateGenerator, extent: Bounds): number {
	const middle = (extent.minY + extent.maxY) * HALF;
	const height = extent.maxY - extent.minY;
	return generator.latitudeDeg - ((y - middle) / height) * generator.spanDeg;
}

/** Warmth at sea level at every cell of the grid, row by row. */
function seaLevelWarmth(
	grid: CoarseGrid,
	{ generator, extent, frame, metersPerMm }: ClimateInput,
	cache: ClimateCache,
): { at: Float32Array; key: string } {
	const { cellM, originI, originJ, width, height } = grid;
	const of = JSON.stringify({
		generator,
		extent,
		seed: frame.seed,
		metersPerMm,
		grid: [cellM, originI, originJ, width, height],
	});
	if (cache.warmth?.of === of) return cache.warmth;
	const at = new Float32Array(width * height);
	const sizeM = generator.variationMm * metersPerMm;
	const seed = hashString('climate/warmth', frame.seed);
	for (let j = 0; j < height; j++) {
		const y = (originJ + j + HALF) * cellM;
		const ofLatitude = warmthAtLatitude(latitudeAt(y, generator, extent));
		for (let i = 0; i < width; i++) {
			const x = (originI + i + HALF) * cellM;
			const swell = generator.variation > 0 ? noise3(x / sizeM, y / sizeM, WARMTH_Z, seed) : 0;
			at[j * width + i] = clamp01(ofLatitude + generator.variation * swell);
		}
	}
	const warmth = { of, at, key: new Fingerprint().addString(of).digest() };
	cache.warmth = warmth;
	return warmth;
}

/**
 * The climate over the whole map. The very same field comes back while the land's wetness and
 * the climate's settings stand, so nothing downstream takes it for a change.
 */
export function climateField(input: ClimateInput, cache: ClimateCache): ClimateField {
	const { moisture, generator } = input;
	const warmth = seaLevelWarmth(moisture, input, cache);
	const coolingPerM = generator.coolingPerKm / METERS_PER_KM;
	const { last } = cache;
	if (
		last?.moisture === moisture &&
		last.warmth === warmth.at &&
		last.coolingPerM === coolingPerM
	) {
		return last.climate;
	}
	const { cellM, originI, originJ, width, height, wetness } = moisture;
	const key = new Fingerprint()
		.addString(moisture.key)
		.addString(warmth.key)
		.addNumber(coolingPerM)
		.digest();
	const climate = {
		cellM,
		originI,
		originJ,
		width,
		height,
		wetness,
		warmth: warmth.at,
		coolingPerM,
		key,
	};
	cache.last = { moisture, warmth: warmth.at, coolingPerM, climate };
	return climate;
}
