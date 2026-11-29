// The peaks a world's map shows, as the editor points at them (PLAN D10, DATA_MODEL §4.6).
import { worldConfig } from '@map/packs';
import type { DeriveInput, EngineCaches } from './derive';
import { peakAt, type Summit, summitOf } from './terrain';

/**
 * The peak a point of the ground means on a world's map as last derived: the one whose slopes
 * stand highest there. Nothing where no peak's slopes reach, or before the map is derived.
 */
export function peakOn(
	input: DeriveInput,
	caches: EngineCaches,
	x: number,
	y: number,
): Summit | undefined {
	const heights = caches.heights.last?.heights;
	if (!heights) return undefined;
	const { terrain } = worldConfig(input.style, input.settings);
	return peakAt(heights, x, y, terrain, input.view.metersPerMm);
}

/** A peak as a world's map as last derived shows it, by its id; nothing where it does not show. */
export function peakShown(caches: EngineCaches, id: string): Summit | undefined {
	const heights = caches.heights.last?.heights;
	return heights && summitOf(heights, id);
}
