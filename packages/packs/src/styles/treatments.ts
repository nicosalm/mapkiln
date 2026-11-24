// How a style draws a cover class (forest, woodland...). Cover is shown the way the terrain
// is: as tone in the surface.

/**
 * Tree cover: a grain of small mounds in the surface's wash, lit like the ground they stand
 * on. The grain and its tone are the style's; a class only says how densely its trees stand.
 */
export interface CoverTreatment {
	/** Share of the grain's mounds that stand, 0 to 1: 1 is closed forest, less is open woodland. */
	density: number;
}
