// Shapes a peak may be made in instead of its own (DATA_MODEL §4.6), each registered under the
// id a peak's patch names it by. A peak's own shape, its faces cut and its slopes folded, is
// the terrain's; one of these takes its place where it stands and leaves every other peak as
// it was. Their measures are the terrain generator's, so a pack sets them.
import type { TerrainGenerator } from '@map/packs';
import type { PeakPatch } from './peak-patches';

/** A peak as a shape reads it: how far its foot lies from its middle, and how high it stands, as a share of the tallest. */
export interface ShapedPeak {
	footM: number;
	share: number;
}

export interface PeakShape {
	/**
	 * How high the peak stands this far from its middle, as a share of the tallest: nothing at
	 * its foot and beyond it.
	 */
	at(distanceM: number, peak: ShapedPeak, generator: TerrainGenerator): number;
}

/** A volcano: a smooth cone whose flanks sweep down from the rim of the crater sunk in its top. */
const volcano: PeakShape = {
	at(distanceM, { footM, share }, generator) {
		const out = distanceM / footM;
		if (out >= 1) return 0;
		const rim = generator.volcanoCraterOfFoot;
		if (out < rim) {
			const across = out / rim;
			return share * (1 - generator.volcanoCraterDepth * (1 - across * across));
		}
		const up = (1 - out) / (1 - rim);
		const hollow = generator.volcanoHollow;
		return share * up * (1 - hollow + hollow * up);
	},
};

/** Every shape there is, by id. */
export const PEAK_SHAPES: Readonly<Record<string, PeakShape>> = { volcano };

/** The shape a patch makes its peak in, where it names one there is. */
export function peakShapeOf(patch: PeakPatch | undefined): PeakShape | undefined {
	const id = patch?.shape;
	return id !== undefined && Object.hasOwn(PEAK_SHAPES, id) ? PEAK_SHAPES[id] : undefined;
}
