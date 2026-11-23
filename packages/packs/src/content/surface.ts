// How painted land becomes natural coastline. The coast is the sea-level contour of
// (signed distance to the painted edge) + (fractal noise scaled by the stroke's corridor),
// the approach mapgen4 popularized: islets and inlets emerge on their own, and the coast
// never strays farther from the drawn edge than the corridor allows. Genre-neutral.

export interface SurfaceGenerator {
	/** Largest displacement, as a fraction of the stroke's corridor (its precision). */
	amplitudeOfCorridor: number;
	/** Longest noise wavelength, as a multiple of the corridor. */
	baseWavelengthOfCorridor: number;
	/** Shortest wavelength on paper; finer detail appears only on finer-scale maps. */
	finestWavelengthMm: number;
	/** Field grid spacing as a fraction of the finest wavelength. */
	gridOfFinest: number;
	/** Wavelength ratio between octaves. Octaves sit on a fixed world-space ladder from this anchor. */
	lacunarity: number;
	ladderAnchorM: number;
	/** How fast detail fades with wavelength: 1 = rugged mid-scale character, 1.5 = smoother. */
	spectralSlope: 1 | 1.5;
	/** Domain warp strength as a fraction of the base wavelength: bends bays and headlands. */
	warpOfWavelength: number;
	/** Radius over which neighboring strokes' corridors blend, as a multiple of the largest corridor. */
	blendOfCorridor: number;
	/** Corner-cutting passes on the extracted contour. */
	smoothingPasses: number;
	/**
	 * Cartographic generalization: islands and lakes smaller than this on paper are dropped,
	 * so the map shows deliberate features rather than specks.
	 */
	minFeatureAreaMm2: number;
}

export const surfaceGenerator: SurfaceGenerator = {
	amplitudeOfCorridor: 2.5,
	baseWavelengthOfCorridor: 12,
	finestWavelengthMm: 2,
	gridOfFinest: 0.4,
	lacunarity: 2.1,
	ladderAnchorM: 1,
	spectralSlope: 1,
	warpOfWavelength: 1,
	blendOfCorridor: 2,
	smoothingPasses: 2,
	minFeatureAreaMm2: 0.25,
};
