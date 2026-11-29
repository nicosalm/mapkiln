// Peaks changed by hand (PLAN D10, DATA_MODEL §4.6): taken away, moved, or set larger or
// smaller. A peak is a point of the terrain's scatter and is known by that point's stable id;
// its patch is applied where the heights are made, so the ground, its rivers and its roads all
// answer to it. A patch whose peak the terrain no longer makes does nothing, and holds again
// once the peak is back.

/**
 * The least and the most a peak may be scaled by: at the most, the smallest peak a range makes
 * (an eighth of the largest) grows to twice the largest, a lone mountain over the plain.
 */
export const PEAK_SCALE = { least: 0.5, most: 16 } as const;

/**
 * The largest a peak may be grown to, as a share of the largest peak a range makes: twice it,
 * a lone mountain over the plain, whatever size the peak was made at. So a small peak may be
 * grown far further than a large one, and none past the rest of the map.
 */
export const LONE_PEAK_OF_LARGEST = 2;

/** The most a peak whose slopes reach this far may be scaled by, of `PEAK_SCALE`'s range. */
export function peakScaleMost(reachM: number, largestReachM: number): number {
	return Math.min(PEAK_SCALE.most, Math.max(1, (LONE_PEAK_OF_LARGEST * largestReachM) / reachM));
}

/** What a world says of one peak beside what the terrain makes of it: each part absent where the terrain's own holds. */
export interface PeakPatch {
	removed?: true;
	/** How far it was moved, in world meters. */
	offsetM?: { x: number; y: number };
	/** How far its slopes reach and how high it stands, as a share of what its place makes them. */
	scale?: number;
	/** The shape it is made in instead of a peak's own, by the id it is registered under. */
	shape?: string;
}

/** What a world says of its peaks, by the ids of the scatter points they stand at. */
export type PeakPatches = Readonly<Record<string, PeakPatch>>;

export const NO_PEAK_PATCHES: PeakPatches = {};

/** The scale a peak is made at: its own where it has one, kept within what is allowed. */
export function peakScaleOf(patch: PeakPatch | undefined): number {
	const scale = patch?.scale;
	if (scale === undefined || !Number.isFinite(scale)) return 1;
	return Math.min(PEAK_SCALE.most, Math.max(PEAK_SCALE.least, scale));
}

/** How far a peak was moved, if it was. */
export function peakOffsetOf(patch: PeakPatch | undefined): { x: number; y: number } | undefined {
	const offset = patch?.offsetM;
	if (!offset || !Number.isFinite(offset.x) || !Number.isFinite(offset.y)) return undefined;
	return offset.x === 0 && offset.y === 0 ? undefined : { x: offset.x, y: offset.y };
}

/** One patch as plain values, as it changes its peak: what a cache keys it by. */
export function peakPatchKey(id: string, patch: PeakPatch | undefined): string {
	return JSON.stringify([
		id,
		patch?.removed === true,
		peakOffsetOf(patch) ?? null,
		peakScaleOf(patch),
		patch?.shape ?? null,
	]);
}

/** The patches in an order of their own: what a cache keys them by. */
export function peakPatchesKey(patches: PeakPatches): string {
	return Object.keys(patches)
		.sort()
		.map((id) => peakPatchKey(id, patches[id]))
		.join();
}
