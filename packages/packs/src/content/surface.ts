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
	 * Cartographic generalization: features smaller than these on paper are dropped, so the
	 * map shows deliberate features rather than specks. Lakes need more area than islets: a
	 * tiny islet off a coast reads as natural, a tiny lake reads as a blot.
	 */
	minIsletAreaMm2: number;
	minLakeAreaMm2: number;
	/**
	 * The narrowest stroke the coast keeps, in field grid cells. Thinner strokes fall between
	 * grid samples and break up, so brushes never paint thinner than this.
	 */
	finestStrokeOfGrid: number;
	/**
	 * Upper bounds that keep results local and seam-free: a stroke's corridor is capped at this
	 * size on paper, and its roughness at `roughnessMax`. Fixed caps (rather than "largest
	 * stroke so far") mean one new stroke never changes the coast far away.
	 */
	corridorMaxMm: number;
	roughnessMax: number;
	/**
	 * When set, edges only roughen inward from what was painted, never beyond it: right for
	 * areas such as forests, where marks must stay where the user painted.
	 */
	inwardOnly: boolean;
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
	blendOfCorridor: 1,
	smoothingPasses: 2,
	minIsletAreaMm2: 0.25,
	minLakeAreaMm2: 1,
	finestStrokeOfGrid: 1.6,
	corridorMaxMm: 6,
	roughnessMax: 1,
	inwardOnly: false,
};

/**
 * Edges of painted areas (mountains, forests): gentler than coasts and inward only, so a
 * forest keeps a natural edge yet never reaches past the brush.
 */
export const areaGenerator: SurfaceGenerator = {
	...surfaceGenerator,
	amplitudeOfCorridor: 1.2,
	baseWavelengthOfCorridor: 5,
	inwardOnly: true,
};
