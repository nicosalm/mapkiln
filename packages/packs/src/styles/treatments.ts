// How a style draws a cover class (forest, marsh...) as marks standing on the terrain. Each
// treatment names a renderer the engine registers under the same kind; the numbers are its
// parameters, all in paper millimeters.

interface TreatmentBase {
	/** Marks keep at least this far inside the area's edge. */
	edgeMarginMm: number;
	/** Clear space kept around rivers, beyond their banks. */
	riverGapMm: number;
}

/**
 * Tree crowns, shaded on one side. Packed tightly with no trunks they read as a forest canopy
 * seen from above; spaced out on trunks, as open woodland.
 */
export interface TreesTreatment extends TreatmentBase {
	kind: 'trees';
	spacingMm: number;
	crownMm: number;
	/** Trunk length as a share of the crown; 0 draws crowns only. */
	trunkOfCrown: number;
	lineWidthMm: number;
}

/** Marsh: short level strokes with reed tufts. */
export interface ReedsTreatment extends TreatmentBase {
	kind: 'reeds';
	spacingMm: number;
	lengthMm: number;
	lineWidthMm: number;
}

export type AreaTreatment = TreesTreatment | ReedsTreatment;

export type TreatmentKind = AreaTreatment['kind'];
