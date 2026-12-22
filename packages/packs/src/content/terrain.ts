// How the land's height is built (DATA_MODEL §6, step 2), after mapgen4. Genre-neutral: the
// content pack's relief classes say how high the land wants to be (its intent, 0 to 1), and
// this turns intent into ground. Low intent gives rolling ground; as intent grows, peaks blend
// in by its square, so plains become foothills and foothills become mountains with no step.
//
// Distances across the map are in paper millimeters, like every drawn size: terrain is shown
// lifted by a fixed amount on paper, so its slopes read the same at any map scale. Heights
// are in meters.

export interface TerrainGenerator {
	/** Resolution of the heightfield, on paper. */
	cellMm: number;
	/** Lowlands rise to this height... */
	landRiseM: number;
	/** ...over this distance inland from the coast. */
	landRiseMm: number;
	/**
	 * The shore's bank: the land's first, steeper step up from the water, this high and this
	 * far in. Lit from one side, it gives every coast a bevel.
	 */
	bankM: number;
	bankMm: number;
	/**
	 * How far out to sea the distance from the shore is tracked exactly: the coast is drawn
	 * within it. Water beyond is known only by its depth.
	 */
	offshoreMm: number;
	/** The sea floor falls away from the shore to this depth... */
	seaDepthM: number;
	/** ...reached this far from the nearest land. */
	seaReachMm: number;
	/**
	 * On the way out the depth varies by up to this share of the full depth, in swells this
	 * long: shelves and basins rather than even rings around the land.
	 */
	seaVariation: number;
	seaWavelengthMm: number;
	/**
	 * What varies slowly (the sea floor, how much room relief has) is kept on a grid this many
	 * cells coarser than the heightfield: a multiple of four.
	 */
	coarseCells: number;
	/**
	 * Low ground (a basin) keeps at least this share of the land's rise from the shore, however
	 * far it is let down: it slopes to the water and never sinks to its level.
	 */
	basinFloor: number;
	/**
	 * A plateau's scarp climbs from its painted edge to its top over this distance on paper: as
	 * steep as the ground gets, and drawn as a cliff.
	 */
	scarpMm: number;
	/**
	 * Partway up the scarp breaks into a bench: a ledge at this share of the climb, taking this
	 * share of the scarp's width.
	 */
	benchAt: number;
	benchWidth: number;
	/**
	 * The scarp is notched: its foot and its rim stand back by up to this much on paper, in
	 * buttresses about this far apart with gullies between them, cut finer by this share.
	 */
	gullyMm: number;
	gullyWavelengthMm: number;
	gullyFinerShare: number;
	/**
	 * Higher relief painted against a plateau stands on it: the plateau runs on under it, easing
	 * down to nothing this far in on paper.
	 */
	tableUnderMm: number;
	/** Gentle undulation everywhere on land: its height and the spacing of its swells. */
	lowlandNoiseM: number;
	lowlandWavelengthMm: number;
	/** Rolling ground under partial intent (hills): its height and the spacing of its swells. */
	hillM: number;
	hillWavelengthMm: number;
	/** Height of the tallest peaks, where intent is full. */
	peakM: number;
	/** Spacing between neighboring peaks of the largest size. */
	peakSpacingMm: number;
	/**
	 * Peaks range over this many listed sizes, from the largest down. A peak may be any size in
	 * that range: the list only says how height follows size.
	 */
	peakSizes: number;
	/** Each listed size is this share of the one before in spacing... */
	peakSizeStep: number;
	/** ...and this share in height: a little less, so foothills are gentler than peaks. */
	peakHeightStep: number;
	/**
	 * How large the peaks in the middle of a range are, as a share of its half-width: a wide
	 * range gets the largest, a thin stroke a ridge of small ones, so every brush size makes
	 * mountains its own size.
	 */
	peakSizeOfRoom: number;
	/**
	 * Peaks at a range's edge are this share of the size of those in its middle, and grow
	 * evenly with the way in. Too small a share rims a wide range with a bead of tiny peaks.
	 */
	peakSizeAtEdge: number;
	/** Peaks are this share larger or smaller than their place calls for, in patches this long. */
	peakSizeVariation: number;
	peakSizeWavelengthMm: number;
	/**
	 * A range's outer belt is foothills: peaks there stand low for their size, and rounder,
	 * reaching their full height this share of the way from the range's edge to its middle. So
	 * a range meets the plain as gentle ground that steepens inward, never as a wall. 0 stands
	 * every peak at full height.
	 */
	foothillWay: number;
	/** The ground rises from a painted edge to its full intent over this distance... */
	edgeRampMm: number;
	/** ...starting this share of the way along it, not at the edge itself. */
	peakStartOfRamp: number;
	/** How far a peak's slopes run before reaching its foot, as a multiple of the spacing. */
	peakReachOfSpacing: number;
	/**
	 * How hollow a peak's slopes are: 0 runs them straight from summit to foot, 1 makes them
	 * twice as steep at the summit and level at the foot. Hollow slopes ease into the ground
	 * they stand on, and their shading fades with them.
	 */
	peakHollow: number;
	/** The lowest peaks stand this share below the tallest. */
	peakVariation: number;
	/** Whole groups of peaks stand up to this share lower still, in massifs and passes... */
	massifVariation: number;
	/** ...this many peaks across. */
	massifOfSpacing: number;
	/**
	 * How cut the peaks are: 0 gives round cones, 1 flat faces meeting in sharp ridges, which
	 * catch the light as planes.
	 */
	peakFacet: number;
	/** A peak has five faces at least, and at most this many. */
	peakFacesMost: number;
	/**
	 * How round the tops of low peaks are: 0 leaves them as pointed as the tallest, 1 makes
	 * them domes, level at the summit and easing into the ground at the foot, with no faces
	 * cut into them. It is what tells hills from mountains.
	 */
	peakRound: number;
	/** Peaks are that round where the intent is at most this, which is a hill's... */
	peakRoundBelow: number;
	/** ...and as pointed as ever from this intent up, sharpening in between. */
	peakSharpFrom: number;
	/** Slopes are bent by this share of the spacing, so no peak is a perfect cone... */
	foldOfSpacing: number;
	/** ...in folds this long, as a multiple of the spacing. */
	foldWavelengthOfSpacing: number;
	/** A volcano's crater reaches this share of the way from its middle to its foot... */
	volcanoCraterOfFoot: number;
	/** ...and sinks this share of its rim's height at its middle: the summit is blown away. */
	volcanoCraterDepth: number;
	/**
	 * How hollow a volcano's flanks are, as `peakHollow` says of a peak's: they sweep down
	 * steeply from the rim and ease far out into the ground they stand on. A volcano has no
	 * faces cut into it.
	 */
	volcanoHollow: number;
}

export const terrainGenerator: TerrainGenerator = {
	cellMm: 0.2,
	landRiseM: 180,
	landRiseMm: 4,
	bankM: 120,
	bankMm: 0.3,
	offshoreMm: 1,
	seaDepthM: 4_000,
	seaReachMm: 40,
	seaVariation: 0.3,
	seaWavelengthMm: 24,
	coarseCells: 8,
	basinFloor: 0.15,
	scarpMm: 0.8,
	benchAt: 0.6,
	benchWidth: 0.25,
	gullyMm: 1.5,
	gullyWavelengthMm: 2.6,
	gullyFinerShare: 0.45,
	tableUnderMm: 4,
	lowlandNoiseM: 60,
	lowlandWavelengthMm: 6,
	hillM: 320,
	hillWavelengthMm: 2.4,
	peakM: 5_000,
	peakSpacingMm: 6.4,
	peakSizes: 7,
	peakSizeStep: Math.SQRT1_2,
	peakHeightStep: 0.7,
	peakSizeOfRoom: 0.65,
	peakSizeAtEdge: 0.3,
	peakSizeVariation: 0.3,
	peakSizeWavelengthMm: 9,
	foothillWay: 0.55,
	edgeRampMm: 1.2,
	peakStartOfRamp: 0.15,
	peakReachOfSpacing: 1.05,
	peakHollow: 0.7,
	peakVariation: 0.3,
	massifVariation: 0.35,
	massifOfSpacing: 3.5,
	peakFacet: 0.75,
	peakRound: 1,
	peakRoundBelow: 0.5,
	peakSharpFrom: 0.9,
	peakFacesMost: 7,
	foldOfSpacing: 0.1,
	foldWavelengthOfSpacing: 0.9,
	volcanoCraterOfFoot: 0.3,
	volcanoCraterDepth: 0.5,
	volcanoHollow: 0.75,
};
