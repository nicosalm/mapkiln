// How painted territories become borders (DATA_MODEL §6 step 6). People paint a territory
// loosely along a river; the border is then the river itself, for as long as the two keep
// near each other. Genre-neutral.

export interface PoliticalGenerator {
	/**
	 * A territory's edge painted within this far of a watercourse, on paper, runs along the
	 * watercourse instead.
	 */
	snapMm: number;
	/**
	 * An edge painted within this much farther is drawn toward the watercourse, the less the
	 * farther it lies: a border leaves a river in a curve, not in a step.
	 */
	easeMm: number;
}

export const politicalGenerator: PoliticalGenerator = {
	snapMm: 4,
	easeMm: 4,
};
