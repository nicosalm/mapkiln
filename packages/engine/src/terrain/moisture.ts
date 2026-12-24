// How wet the land is (PLAN D62): the rain the weather lets fall, as a field a style can tone
// the ground by. It lies on the sea floor's coarse grid, one value to a node of the rain, and
// is evened out so that wet land and dry meet without an edge.
import type { WatercourseGenerator } from '@map/packs';
import type { CoarseGrid } from '@map/scene';
import { Fingerprint, hashString, noise3 } from '@map/shared';
import type { WorldFrame } from '../geometry';
import { clamp01 } from '../math';

/**
 * One pass of the evening-out weighs a cell twice and each neighbor along a line once, which
 * spreads a value by this much, as a variance in cells squared.
 */
const PASS_VARIANCE = 0.5;
const OWN_WEIGHT = 2;
const PASS_WEIGHT = OWN_WEIGHT + 2;
const HALF = 0.5;
const PATCH_Z = 77.3;
/** Inside each patch lie smaller ones, this share as far across and this share as strong. */
const SMALLER_PATCHES = 0.5;

/** How wet the land is over the whole map, on the grid of the rain's nodes. */
export interface Moisture extends CoarseGrid {
	/** Wetness at each cell center, row by row from the north-west: 0 is parched, 1 soaked. */
	wetness: Float32Array;
}

/** Where patches of wetter and drier ground lie, kept while the grid stays where it is. */
export class PatchCache {
	last?: { of: string; at: Float32Array };
}

/**
 * How much wetter (above zero) or drier each cell of the grid is than its rain alone makes it,
 * from -1 to 1. It belongs to the place and the world's seed, not to the weather, so it
 * outlasts every change to the land that keeps the grid where it is.
 */
export function moisturePatches(
	grid: CoarseGrid,
	generator: WatercourseGenerator,
	frame: WorldFrame,
	metersPerMm: number,
	cache: PatchCache,
): Float32Array {
	const { cellM, originI, originJ, width, height } = grid;
	const sizeM = generator.moisturePatchMm * metersPerMm;
	const of = `${frame.seed}:${sizeM}:${cellM}:${originI},${originJ},${width},${height}`;
	if (cache.last?.of === of) return cache.last.at;
	const seed = hashString('moisture/patches', frame.seed);
	const at = new Float32Array(width * height);
	for (let j = 0; j < height; j++) {
		const v = ((originJ + j + HALF) * cellM) / sizeM;
		for (let i = 0; i < width; i++) {
			const u = ((originI + i + HALF) * cellM) / sizeM;
			at[j * width + i] =
				(noise3(u, v, PATCH_Z, seed) +
					SMALLER_PATCHES * noise3(u / SMALLER_PATCHES, v / SMALLER_PATCHES, PATCH_Z, seed + 1)) /
				(1 + SMALLER_PATCHES);
		}
	}
	cache.last = { of, at };
	return at;
}

/**
 * Evens a field out along its rows, then along its columns; past the grid's edge lies the
 * edge. The cells at the ends of a line are done apart from the rest, which then read their
 * neighbors without asking where the grid ends: this runs over the whole map on every edit
 * that changes the ground.
 */
function evenOut(values: Float32Array, width: number, height: number, scratch: Float32Array) {
	const lastColumn = width - 1;
	for (let row = 0; row < values.length; row += width) {
		const end = row + lastColumn;
		const first = values[row] ?? 0;
		const last = values[end] ?? 0;
		scratch[row] = (first * (OWN_WEIGHT + 1) + (values[Math.min(end, row + 1)] ?? 0)) / PASS_WEIGHT;
		scratch[end] = (last * (OWN_WEIGHT + 1) + (values[Math.max(row, end - 1)] ?? 0)) / PASS_WEIGHT;
		for (let k = row + 1; k < end; k++) {
			scratch[k] =
				((values[k - 1] ?? 0) + OWN_WEIGHT * (values[k] ?? 0) + (values[k + 1] ?? 0)) / PASS_WEIGHT;
		}
	}
	const lastRow = (height - 1) * width;
	for (let k = 0; k < values.length; k++) {
		const north = k < width ? k : k - width;
		const south = k < lastRow ? k + width : k;
		values[k] =
			((scratch[north] ?? 0) + OWN_WEIGHT * (scratch[k] ?? 0) + (scratch[south] ?? 0)) /
			PASS_WEIGHT;
	}
}

/** What changes the wetness of a place besides its rain, per node of the grid, row by row. */
export interface WetPlaces {
	/** See `moisturePatches`. */
	patches?: Float32Array;
	/** How far each node lies into a marsh, 0 to 1. A marsh is soaked even where little rain falls. */
	marsh?: Float64Array;
}

/**
 * The wetness of the land at each node of `grid`, row by row, from its rain, the patches and the
 * marshes. The same input always gives the same field and the same key.
 */
export function moistureField(
	grid: CoarseGrid,
	rain: Float64Array,
	generator: WatercourseGenerator,
	metersPerMm: number,
	{ patches, marsh }: WetPlaces = {},
): Moisture {
	const { cellM, originI, originJ, width, height } = grid;
	const { parchedRain, soakingRain } = generator;
	const wetness = new Float32Array(rain.length);
	for (let k = 0; k < rain.length; k++) {
		wetness[k] = clamp01(((rain[k] ?? 0) - parchedRain) / (soakingRain - parchedRain));
	}
	const blendCells = (generator.moistureBlendMm * metersPerMm) / cellM;
	const passes = Math.round((blendCells * blendCells) / PASS_VARIANCE);
	const scratch = new Float32Array(wetness.length);
	for (let pass = 0; pass < passes; pass++) evenOut(wetness, width, height, scratch);
	if (patches && generator.moisturePatchiness > 0) {
		for (let k = 0; k < wetness.length; k++) {
			const patchy = (wetness[k] ?? 0) * (1 + generator.moisturePatchiness * (patches[k] ?? 0));
			wetness[k] = clamp01(patchy);
		}
	}
	if (marsh) {
		for (let k = 0; k < wetness.length; k++) {
			const dry = 1 - (wetness[k] ?? 0);
			if ((marsh[k] ?? 0) > 0) wetness[k] = 1 - dry * (1 - (marsh[k] ?? 0));
		}
	}
	const key = new Fingerprint().addNumber(cellM).add(originI).add(originJ).add(width).add(height);
	// Every bit of every value, a whole value at a time.
	const bits = new Int32Array(wetness.buffer);
	for (let k = 0; k < bits.length; k++) key.add(bits[k] ?? 0);
	return { cellM, originI, originJ, width, height, wetness, key: key.digest() };
}
