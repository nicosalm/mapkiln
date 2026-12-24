// How routes find their way (DATA_MODEL §6 step 5). People draw a road roughly, from one
// place to another; the road on the map is the easiest way between its ends within reach of
// the stroke: along valleys, over the lowest pass, across a river where a crossing costs
// least. Which kinds of route there are is the content pack's; what each finds easy is a
// routing profile, registered here under its id. Genre-neutral.

/** What a kind of route finds easy and hard: what its way is chosen by. */
export type RoutingProfile = OverlandProfile | SeawayProfile;

/** A way over the ground. */
export interface OverlandProfile {
	over: 'land';
	/**
	 * The grade (rise over run) at which a stretch costs twice its length. Cost grows with the
	 * square of the grade, so a way winds to keep its climbs gentle.
	 */
	easyGrade: number;
	/** However steep, a stretch costs no more than this many times its length: a way is always found. */
	steepestCost: number;
	/**
	 * What crossing a watercourse costs: this much level road, on paper, and this many times
	 * the water's width besides. A way crosses as seldom as it can, and where the water is narrow.
	 */
	bridgeMm: number;
	bridgeOfWidth: number;
	/**
	 * What a stretch over a lake or the sea costs, in times its length: a way keeps to the land
	 * while there is land to keep to, and is still found where there is none.
	 */
	waterCost: number;
	/**
	 * What the densest cover adds to a stretch through it, in times its length: a way goes round
	 * a wood where that is not much farther, and through it where it is.
	 */
	coverCost: number;
}

/**
 * A way ships take: over the sea and lakes, along the stroke it was drawn with, standing off the
 * shore where there is room to, and drawn as one long curve. Rivers are nothing to it.
 */
export interface SeawayProfile {
	over: 'water';
	/**
	 * What a stretch over land costs, in times its length: a way keeps to the water while there is
	 * water to keep to, and is still found from a harbor inland or across an isthmus.
	 */
	landCost: number;
	/**
	 * What land costs within `harborMm` of either end, on paper: a way leaves a harbor over the
	 * spit beside it, where it is not drawn, and does not hook round it.
	 */
	harborCost: number;
	harborMm: number;
	/**
	 * What the water at the shore's edge adds to a stretch over it, in times its length: less and
	 * less out to `clearMm` on paper, where the water is open.
	 */
	shoreCost: number;
	clearMm: number;
	/**
	 * What the edge of its stroke's reach adds to a stretch there, in times its length, and less and
	 * less in toward the stroke itself: over open water a way keeps the sweep it was drawn with.
	 */
	strayCost: number;
	/** The way found is eased over this length on paper, which takes the lattice's zigzags out of it. */
	easeMm: number;
	/** Its curve lies within this of the way found, on paper: a hand's wobbles go, and its sweep stays. */
	fitMm: number;
	/** Where nothing bends it, it bows aside by this share of its length, and by this at most on paper. */
	bowOf: number;
	bowMostMm: number;
}

export interface RouteGenerator {
	/** The spacing, on paper, of the points a way is searched through. */
	stepMm: number;
	/** A way has at least this far to either side of its stroke to find itself in, on paper. */
	leastCorridorMm: number;
	/**
	 * A way found is drawn as straight as it may be: a stretch of it is drawn straight where
	 * that crosses no more water and costs no more than this share of the stretch's length
	 * above the stretch as found.
	 */
	straightenWithin: number;
	/** A corner of the way is rounded from this far before it to this far after, on paper. */
	roundMm: number;
	/** A rounded corner is drawn through this many points. */
	roundPoints: number;
	/** A rounded corner may leave the stroke's reach by this much on paper, where the reach itself bends sharply. */
	roundPastMm: number;
	/**
	 * Water narrower than this on paper is a brook: a way runs over it wherever it comes to it,
	 * without a bridge, where a river is crossed at the place found for it.
	 */
	brookMm: number;
	/** The whole way is eased over this far to either side of each of its points, on paper: no kink is left in it. */
	easeMm: number;
	/**
	 * Where the ground is level and no water is near, a way wanders aside from the line it was
	 * found on, as far as this on paper: bends on bends, `wanderBends` sizes in all, each half as
	 * long and half as far as the last, the longest `wanderWavelengthMm`. Nothing wanders at 0.
	 */
	wanderMm: number;
	wanderWavelengthMm: number;
	wanderBends: number;
	/** Routing profiles by id: each of a content pack's route classes names its own. */
	profiles: Record<string, RoutingProfile>;
}

export const routeGenerator: RouteGenerator = {
	stepMm: 0.3,
	leastCorridorMm: 1,
	straightenWithin: 0.02,
	roundMm: 4,
	roundPoints: 16,
	roundPastMm: 1.2,
	brookMm: 0.1,
	easeMm: 2,
	wanderMm: 1.3,
	wanderWavelengthMm: 7,
	wanderBends: 2,
	profiles: {
		road: {
			over: 'land',
			easyGrade: 0.03,
			steepestCost: 40,
			bridgeMm: 3,
			bridgeOfWidth: 20,
			waterCost: 12,
			coverCost: 4,
		},
		trail: {
			over: 'land',
			easyGrade: 0.08,
			steepestCost: 25,
			bridgeMm: 1.5,
			bridgeOfWidth: 30,
			waterCost: 20,
			coverCost: 4,
		},
		railroad: {
			over: 'land',
			easyGrade: 0.012,
			steepestCost: 60,
			bridgeMm: 4,
			bridgeOfWidth: 25,
			waterCost: 30,
			coverCost: 1,
		},
		'sea-lane': {
			over: 'water',
			landCost: 40,
			harborCost: 2,
			harborMm: 5,
			shoreCost: 6,
			clearMm: 1,
			strayCost: 3,
			easeMm: 3,
			fitMm: 2.5,
			bowOf: 0.08,
			bowMostMm: 12,
		},
	},
};
