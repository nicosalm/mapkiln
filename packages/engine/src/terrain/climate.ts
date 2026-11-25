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
/** Inside each swell of warmth lie smaller ones, this share as far across and this share as strong. */
const SMALLER_SWELLS = 0.4;

/** What warmth by the sea is made of: where the map lies, and the swells in it. */
export interface WarmthInput {
	generator: ClimateGenerator;
	/** The world's bounds: latitude runs from its north edge to its south. */
	extent: Bounds;
	frame: WorldFrame;
	metersPerMm: number;
}

export interface ClimateInput extends WarmthInput {
	/** How wet the land is: the climate lies on its grid. */
	moisture: Moisture;
}

/** How warm it is by the sea, anywhere on the map. */
export interface Warmth {
	/** Warmth at sea level at a world point: 0 as at a pole, 1 as at the equator. */
	at(x: number, y: number): number;
	/** Warmth lost for every meter the ground stands above the sea. */
	coolingPerM: number;
	/** Names everything the warmth is made of: equal keys mean the same warmth everywhere. */
	key: string;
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

/**
 * How warm it is by the sea at any point of the map: its latitude's warmth, with slow swells
 * so that no line of equal warmth is ruled. It belongs to the place and the climate's
 * settings alone, not to the ground or to any grid.
 */
export function warmthOf({ generator, extent, frame, metersPerMm }: WarmthInput): Warmth {
	const sizeM = generator.variationMm * metersPerMm;
	const seed = hashString('climate/warmth', frame.seed);
	return {
		at: (x, y) => {
			// Swells within swells, so a line of equal warmth runs like a coast and not in lobes.
			const swell =
				generator.variation > 0
					? (noise3(x / sizeM, y / sizeM, WARMTH_Z, seed) +
							SMALLER_SWELLS *
								noise3(
									x / (sizeM * SMALLER_SWELLS),
									y / (sizeM * SMALLER_SWELLS),
									WARMTH_Z,
									seed + 1,
								)) /
						(1 + SMALLER_SWELLS)
					: 0;
			return clamp01(
				warmthAtLatitude(latitudeAt(y, generator, extent)) + generator.variation * swell,
			);
		},
		coolingPerM: generator.coolingPerKm / METERS_PER_KM,
		key: new Fingerprint()
			.addString(JSON.stringify({ generator, extent, seed: frame.seed, metersPerMm }))
			.digest(),
	};
}

/** Warmth at sea level at every cell of the grid, row by row. */
function seaLevelWarmth(
	grid: CoarseGrid,
	warmth: Warmth,
	cache: ClimateCache,
): { at: Float32Array; key: string } {
	const { cellM, originI, originJ, width, height } = grid;
	const of = `${warmth.key}:${cellM}:${originI},${originJ},${width},${height}`;
	if (cache.warmth?.of === of) return cache.warmth;
	const at = new Float32Array(width * height);
	for (let j = 0; j < height; j++) {
		const y = (originJ + j + HALF) * cellM;
		for (let i = 0; i < width; i++) at[j * width + i] = warmth.at((originI + i + HALF) * cellM, y);
	}
	const kept = { of, at, key: new Fingerprint().addString(of).digest() };
	cache.warmth = kept;
	return kept;
}

/**
 * The grid the climate lies on: the moisture's, widened to the whole world. The moisture is
 * only known as far from land as the sea floor is, but warmth matters wherever there is
 * water: ice lies on the open sea too.
 */
function climateGrid(moisture: Moisture, extent: Bounds): CoarseGrid {
	const { cellM } = moisture;
	const originI = Math.min(moisture.originI, Math.floor(extent.minX / cellM));
	const originJ = Math.min(moisture.originJ, Math.floor(extent.minY / cellM));
	const endI = Math.max(moisture.originI + moisture.width, Math.ceil(extent.maxX / cellM));
	const endJ = Math.max(moisture.originJ + moisture.height, Math.ceil(extent.maxY / cellM));
	return { cellM, originI, originJ, width: endI - originI, height: endJ - originJ, key: '' };
}

/**
 * The climate over the whole world. The very same field comes back while the land's wetness
 * and the climate's settings stand, so nothing downstream takes it for a change.
 */
export function climateField(
	moisture: Moisture,
	warmthBySea: Warmth,
	extent: Bounds,
	cache: ClimateCache,
): ClimateField {
	const grid = climateGrid(moisture, extent);
	const warmth = seaLevelWarmth(grid, warmthBySea, cache);
	const { coolingPerM } = warmthBySea;
	const { last } = cache;
	if (
		last?.moisture === moisture &&
		last.warmth === warmth.at &&
		last.coolingPerM === coolingPerM
	) {
		return last.climate;
	}
	const { cellM, originI, originJ, width, height } = grid;
	// Beyond the moisture's own grid lies open water, where nothing reads how wet the land is.
	const wetness = new Float32Array(width * height);
	const across = moisture.originI - originI;
	const down = moisture.originJ - originJ;
	for (let j = 0; j < moisture.height; j++) {
		const row = j * moisture.width;
		wetness.set(moisture.wetness.subarray(row, row + moisture.width), (j + down) * width + across);
	}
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
