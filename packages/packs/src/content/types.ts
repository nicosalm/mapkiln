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

/** Relief raises the terrain: a broad massif from the area's edge, carved into ridges. */
export interface ReliefClass extends AreaClass {
	/** Height reached well inside the area, above the surrounding land. */
	peakM: number;
	/** Distance from the area's edge over which it rises to `peakM`. */
	rampM: number;
	/** Share of the height that comes from ridges rather than the smooth massif (0 to 1). */
	ruggedness: number;
	/** Spacing of the main ridges. */
	ridgeWavelengthM: number;
	/** Sharp crests (mountains) or rounded tops (hills). */
	crests: 'sharp' | 'rounded';
}

export type CoverClass = AreaClass;

export interface WatercourseClass {
	id: ClassId;
	label: string;
	noun: string;
}

export interface ContentPack {
	id: string;
	name: string;
	relief: ReliefClass[];
	cover: CoverClass[];
	watercourses: WatercourseClass[];
}
