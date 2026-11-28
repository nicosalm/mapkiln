// How the edge of painted relief and cover becomes a natural one (PLAN D59). A range or a
// forest keeps the ground it was painted on and loses the brush's outline: its edge moves
// inward by fractal noise anchored to the world, as far as the stroke's corridor allows, as a
// coast moves about the edge of painted land. Genre-neutral.

export interface EdgeGenerator {
	/** The most an edge moves inward, as a share of its stroke's corridor (its precision)... */
	amplitudeOfCorridor: number;
	/** ...and never more than this on paper. */
	amplitudeMaxMm: number;
	/** A stroke's corridor counts for no more than this on paper, as a coast's does. */
	corridorMaxMm: number;
	/**
	 * A stroke whose corridor is at least this wide on paper moves by the full share. A finer
	 * one moves by less in proportion, so a thin stroke keeps nearly all of its shape and a
	 * broad one gets a ragged edge.
	 */
	fullCorridorMm: number;
	/** The longest bays, as a multiple of the most the edge moves. */
	wavelengthOfAmplitude: number;
	/** The finest detail of an edge, on paper. */
	finestWavelengthMm: number;
	/** Wavelength ratio between octaves, which sit on a fixed world-space ladder from the anchor. */
	lacunarity: number;
	ladderAnchorM: number;
	/** How fast detail fades with wavelength: 1 gives a craggy line, 1.5 a smoother one. */
	spectralSlope: 1 | 1.5;
	/** Domain warp strength as a fraction of the longest wavelength: bends the bays. */
	warpOfWavelength: number;
	/**
	 * Noise stays near the middle of its range. It is stretched by this much, and clipped, so an
	 * edge ranges from not moved at all to moved by the most it may.
	 */
	contrast: number;
	/** Points along an edge are no farther apart than this on paper. */
	stepMm: number;
	/** Which way an edge runs is judged over this far to either side of a point, on paper. */
	tangentMm: number;
	/** Where strokes of different corridors meet, how far the edge moves blends over this far along it. */
	blendMm: number;
}

/** The owner's pick of three renders, 2026-11-28: bays as deep as a coast's inlets, on a craggy line. */
export const edgeGenerator: EdgeGenerator = {
	amplitudeOfCorridor: 0.65,
	amplitudeMaxMm: 3.9,
	corridorMaxMm: 6,
	fullCorridorMm: 3,
	wavelengthOfAmplitude: 3,
	finestWavelengthMm: 0.8,
	lacunarity: 2.1,
	ladderAnchorM: 1,
	spectralSlope: 1,
	warpOfWavelength: 1,
	contrast: 1.6,
	stepMm: 0.2,
	tangentMm: 1,
	blendMm: 2,
};
