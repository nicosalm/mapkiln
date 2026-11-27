// How point features hold on to the map (DATA_MODEL §4.5). A town put on a river stands on
// the river; one put on a shore stands on the shore. Neither is stored as a place: on every
// derive it stands on whatever watercourse or shore lies near where it was put, so land that
// moves a river takes the town along. Genre-neutral.

export interface PointGenerator {
	/**
	 * A point feature put on a watercourse or a shore stands on it for as long as one lies
	 * within this far, on paper, of where it was put; with none that near it stands where it
	 * was put.
	 */
	holdMm: number;
	/** One that stands on a shore stands this far inland of it, on paper, so its mark touches the water. */
	shoreInsetMm: number;
}

export const pointGenerator: PointGenerator = {
	holdMm: 4,
	shoreInsetMm: 0.3,
};
