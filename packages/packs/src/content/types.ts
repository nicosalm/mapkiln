// What a content pack declares (DATA_MODEL §4.11). The engine sees only opaque class ids and
// the parameters here; genre lives in which classes a pack offers and what they are called.

export type ClassId = string;

export interface AreaClass {
	id: ClassId;
	/** Tool label, e.g. "Mountains". */
	label: string;
	/** What one connected area is called, e.g. "mountain range". */
	regionNoun: string;
}

/**
 * Relief is elevation intent: how high the land wants to be. It rises smoothly inward from the
 * edge of what was painted, so plains turn to foothills and foothills to peaks with no step.
 */
export interface ReliefClass extends AreaClass {
	/**
	 * How high the class raises the land, from 0 (not at all) to 1 (the tallest peaks). Classes
	 * nest: a higher class rises out of every lower one, never out of a trough between them.
	 */
	level: number;
	/**
	 * A class that raises nothing may instead let the ground down by this much, inside what
	 * was painted: low ground, drawn in the style's tone for it, level with the water where it
	 * meets a shore.
	 */
	basinM?: number;
}

/** Cover grows on the land: forest, woodland. */
export interface CoverClass extends AreaClass {
	/** The cover thins out and stops as the land climbs to this height. */
	maxHeightM: number;
}

export interface WatercourseClass {
	id: ClassId;
	label: string;
	noun: string;
}

/** What a stretch of land and a body of water are called. */
export interface SurfaceNouns {
	landmass: string;
	lake: string;
	sea: string;
}

export interface ContentPack {
	id: string;
	name: string;
	surface: SurfaceNouns;
	relief: ReliefClass[];
	cover: CoverClass[];
	watercourses: WatercourseClass[];
}
