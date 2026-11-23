// How the land's height is built (DATA_MODEL §6, step 2). Genre-neutral: the content pack's
// relief classes add their massifs and ridges on top of this.

export interface TerrainGenerator {
	/** Resolution of the heightfield and of the rendered terrain, on paper. */
	cellMm: number;
	/** Lowlands rise to this height... */
	landRiseM: number;
	/** ...over this distance inland from the coast. */
	landRiseDistanceM: number;
	/** Gentle undulation everywhere on land: its height and the spacing of its swells. */
	lowlandNoiseM: number;
	lowlandWavelengthM: number;
	/** Ridges get finer octaves down to this size on paper. */
	finestRidgeMm: number;
}

export const terrainGenerator: TerrainGenerator = {
	cellMm: 0.2,
	landRiseM: 180,
	landRiseDistanceM: 40_000,
	lowlandNoiseM: 60,
	lowlandWavelengthM: 60_000,
	finestRidgeMm: 1,
};
