// How wet the land is (PLAN D62): the rain the weather lets fall, as a field a style can tone
// the ground by. It lies on the sea floor's coarse grid, one value to a node of the rain, and
// is evened out so that wet land and dry meet without an edge.
import type { WatercourseGenerator } from '@map/packs';
import type { CoarseGrid, MoistureField } from '@map/scene';
import { Fingerprint } from '@map/shared';
import { clamp01 } from '../math';

/**
 * One pass of the evening-out weighs a cell twice and each neighbor along a line once, which
 * spreads a value by this much, as a variance in cells squared.
 */
const PASS_VARIANCE = 0.5;
const OWN_WEIGHT = 2;
const PASS_WEIGHT = OWN_WEIGHT + 2;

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

/**
 * The wetness of the land from the rain at each node of `grid`, row by row. Nothing is read
 * but the rain, the grid and how the generator reads rain as wetness, so the same rain gives
 * the same field, key and all.
 */
export function moistureField(
	grid: CoarseGrid,
	rain: Float64Array,
	generator: WatercourseGenerator,
	metersPerMm: number,
): MoistureField {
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
	const key = new Fingerprint().addNumber(cellM).add(originI).add(originJ).add(width).add(height);
	// Every bit of every value, a whole value at a time.
	const bits = new Int32Array(wetness.buffer);
	for (let k = 0; k < bits.length; k++) key.add(bits[k] ?? 0);
	return { cellM, originI, originJ, width, height, wetness, key: key.digest() };
}
