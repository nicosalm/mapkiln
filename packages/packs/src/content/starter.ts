// How a starter continent is laid out (PLAN D94): the strokes a new world may begin with, set
// out by rule from the world's seed and painted as a person paints them, so the coast, the
// rivers and the relief follow from them as they do from anyone's. Genre-neutral: a pack says
// which of its classes the ranges, the hills and the forests are painted in (`StarterClasses`).
//
// Every length is a share of the world's shorter side, so a world of any size gets a continent
// in proportion to it.
import type { ClassId } from './types';

/** A value drawn evenly between two bounds. */
export interface Span {
	least: number;
	most: number;
}

/** The classes of a pack that a starter continent is painted in. */
export interface StarterClasses {
	/** High ground: the ranges. */
	range: ClassId;
	/** Lower ground at the ranges' ends and on its own. */
	hills: ClassId;
	/** The cover on the side of the ranges the weather comes from. */
	forest: ClassId;
	/** A lighter cover in their lee, where the pack has one. */
	grove?: ClassId;
	/** Low ground beside the lake, where the pack has a class for it. */
	basin?: ClassId;
}

export interface StarterGenerator {
	/** Nothing is painted nearer the world's edge than this. */
	marginOfSide: number;
	/** A stroke's precision as a share of its brush, and the most it may be. */
	corridorOfBrush: number;
	corridorMostOfSide: number;

	/** The mainland lies along a spine: this long, tilted from level by up to this much, in this many stretches that each turn by up to `turnRad`. */
	spine: { lengthOfSide: Span; tiltRad: number; stretches: number; turnRad: number };
	/** A broad stroke at each turn of the spine: this wide, set off to one side by up to this share of its width, and drawn out by up to this share of it. */
	lobe: { brushOfSide: Span; offsetOfBrush: number; stretchOfBrush: number };
	/** The stroke from each lobe to the next, which holds the mainland together: narrow for an isthmus, broad for a plain. */
	neckBrushOfSide: Span;
	/** Narrower strokes that run out from the mainland to the sea. */
	peninsulas: { count: Span; brushOfSide: Span; lengthOfSide: Span };
	/** Water painted into the coast between two lobes, toward the spine and no farther than this share of the neck's breadth from it. */
	bays: { count: Span; brushOfSide: Span; reachOfNeck: number };
	/** Water painted inside the mainland. */
	lake: { brushOfSide: Span; lengthOfSide: Span };
	/** Small strokes of land off the mainland's coast, this far from it. */
	islands: { count: Span; brushOfSide: Span; lengthOfSide: Span; offshoreOfSide: Span };

	/** The range along the spine: over this share of its length, set off from it to one side by this much. */
	range: { brushOfSide: Span; alongSpine: Span; offsetOfSide: Span };
	/** A second, shorter range across the land. */
	spur: { brushOfSide: Span; lengthOfSide: Span };
	/** Hills past the ends of the range, and a broader stretch of them on their own. */
	hills: { brushOfSide: Span; lengthOfSide: Span };
	upland: { brushOfSide: Span; lengthOfSide: Span };
	/** Relief keeps this far inside the coast. */
	reliefInsetOfSide: number;

	/** Forest to the windward of the ranges, and lighter cover elsewhere. */
	forests: { count: Span; brushOfSide: Span; lengthOfSide: Span };
	groves: { count: Span; brushOfSide: Span; lengthOfSide: Span };
	/** Cover keeps this far inside the coast. */
	coverInsetOfSide: number;
	/** Low ground reaching out from the lake. */
	basin: { brushOfSide: number; lengthOfSide: number };
}

export const starterGenerator: StarterGenerator = {
	marginOfSide: 0.07,
	corridorOfBrush: 0.3,
	corridorMostOfSide: 0.0175,

	spine: { lengthOfSide: { least: 0.7, most: 1 }, tiltRad: 0.3, stretches: 4, turnRad: 0.6 },
	lobe: { brushOfSide: { least: 0.2, most: 0.38 }, offsetOfBrush: 0.3, stretchOfBrush: 0.4 },
	neckBrushOfSide: { least: 0.1, most: 0.24 },
	peninsulas: {
		count: { least: 2, most: 3 },
		brushOfSide: { least: 0.07, most: 0.12 },
		lengthOfSide: { least: 0.12, most: 0.24 },
	},
	bays: {
		count: { least: 1, most: 2 },
		brushOfSide: { least: 0.05, most: 0.08 },
		reachOfNeck: 0.25,
	},
	lake: { brushOfSide: { least: 0.03, most: 0.045 }, lengthOfSide: { least: 0.03, most: 0.07 } },
	islands: {
		count: { least: 4, most: 7 },
		brushOfSide: { least: 0.025, most: 0.06 },
		lengthOfSide: { least: 0.02, most: 0.09 },
		offshoreOfSide: { least: 0.05, most: 0.16 },
	},

	range: {
		brushOfSide: { least: 0.055, most: 0.075 },
		alongSpine: { least: 0.6, most: 0.9 },
		offsetOfSide: { least: 0.02, most: 0.06 },
	},
	spur: { brushOfSide: { least: 0.04, most: 0.055 }, lengthOfSide: { least: 0.12, most: 0.22 } },
	hills: { brushOfSide: { least: 0.045, most: 0.06 }, lengthOfSide: { least: 0.06, most: 0.12 } },
	upland: { brushOfSide: { least: 0.07, most: 0.1 }, lengthOfSide: { least: 0.04, most: 0.1 } },
	reliefInsetOfSide: 0.025,

	forests: {
		count: { least: 2, most: 4 },
		brushOfSide: { least: 0.07, most: 0.11 },
		lengthOfSide: { least: 0.08, most: 0.2 },
	},
	groves: {
		count: { least: 1, most: 2 },
		brushOfSide: { least: 0.05, most: 0.08 },
		lengthOfSide: { least: 0.06, most: 0.14 },
	},
	coverInsetOfSide: 0.02,
	basin: { brushOfSide: 0.035, lengthOfSide: 0.07 },
};
