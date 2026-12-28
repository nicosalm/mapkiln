// How watercourses come to be (DATA_MODEL §6, steps 3 and 4), after mapgen4. Nobody draws
// them: wind carries humidity in from the sea, the land wrings rain out of it, rain runs
// downhill and gathers, and a watercourse appears wherever enough of it has. Its water widens
// with everything flowing into it and lies in a bed carved into the ground, so its banks
// catch the light; smaller runs of water that never show still crease the land with valleys.
// Genre-neutral. Distances across the map are in paper millimeters, heights in meters.

export interface WatercourseGenerator {
	/** The wind blows from this compass bearing, in degrees: 0 from the north, 90 from the east. */
	windFromDeg: number;
	/** The share of the air's humidity that falls as rain wherever it passes. */
	raininess: number;
	/**
	 * High ground holds less humidity. This share of what the air cannot hold there falls as
	 * extra rain, and the air goes on drier: a wet windward side and a dry lee.
	 */
	rainShadow: number;
	/** How much humidity the air takes up over water, at the water's full depth. */
	evaporation: number;
	/**
	 * Rain by latitude (PLAN D66): wet at the equator and in the middle latitudes, dry in the
	 * belts between them and toward the poles. Rain is up to this share more or less for it.
	 */
	rainBelts: number;
	/**
	 * Rain that falls on land is lost to the air: this share of it, so country far from the sea
	 * the way the wind blows is drier than its coast.
	 */
	inlandDrying: number;
	/**
	 * Rain is also how wet the land reads, which a style tones it by: parched where this little
	 * falls, soaked where this much does, and in proportion between...
	 */
	parchedRain: number;
	soakingRain: number;
	/** ...evened out over this distance, so wet land and dry meet without an edge. */
	moistureBlendMm: number;
	/**
	 * No stretch of country is evenly wet: the land is up to this share wetter or drier than
	 * its rain alone makes it, in patches this far across with smaller ones inside them. Dry
	 * land, with little to vary, stays evenly dry.
	 */
	moisturePatchiness: number;
	moisturePatchMm: number;
	/** Rain becomes flow: each square millimeter of land adds its rainfall squared, times this. */
	flowOfRain: number;
	/**
	 * High ground sheds more of its rain: flow is this many times greater, in proportion, on
	 * the tallest ground. Rivers then rise among the peaks, not out on the plain.
	 */
	highlandFlow: number;
	/** A watercourse is drawn where at least this much flow has gathered. */
	sourceFlow: number;
	/**
	 * Width follows flow: the square root of what a course carries beyond a source's worth,
	 * times this, in millimeters. A course starts as a thread and widens downstream.
	 */
	widthOfRootFlow: number;
	/** No water is drawn wider than this. */
	widestMm: number;
	/**
	 * Flow is worked out between points one to a coarse cell. Each stands at the lowest of
	 * this many spots tried in its cell, so courses keep to low ground between peaks...
	 */
	spotsTried: number;
	/** ...within this share of the cell around its center, so courses do not run along the grid. */
	jitter: number;
	/**
	 * Water is routed as if the land rose this much with every millimeter from the shore, so on
	 * the flattest plain it still runs to the nearest coast, and courses branch like trees.
	 */
	tiltMPerMm: number;
	/**
	 * ...and swelled by up to this much, in swells this long: the lie of the land, too slight
	 * to draw, that gathers courses into trunks instead of leaving them to run side by side.
	 */
	lieM: number;
	lieWavelengthMm: number;
	/**
	 * Courses swing from side to side by up to this far, in bends this long, and again in
	 * `meanderBends` sizes of bend in all, each half as long and half as far as the last: as
	 * rough as a coast.
	 */
	meanderMm: number;
	meanderWavelengthMm: number;
	meanderBends: number;
	/**
	 * High ground confines a course. The largest this many sizes of bend fade out as the
	 * ground climbs from `plainM` to `highlandM`: wide loops on the plain, a straighter run
	 * between peaks.
	 */
	meanderConfined: number;
	plainM: number;
	highlandM: number;
	/**
	 * Between the points flow is worked out at, a course bows aside by up to this far: the
	 * small turns a river makes all along its way.
	 */
	wiggleMm: number;
	/**
	 * On rugged ground a course keeps to the valley floor instead, looking for it this far to
	 * either side. Ground counts as smooth where its height varies by `smoothM` around a
	 * point, and as fully rugged where it varies by `ruggedM`.
	 */
	seekMm: number;
	smoothM: number;
	ruggedM: number;
	/** The water is up to this share wider or narrower than its flow calls for, over this distance. */
	widthVariation: number;
	widthWavelengthMm: number;
	/** Spacing of the points along a course: fine enough that bends read as curves. */
	stepMm: number;
	/** The widest water lies this far below its banks' tops; narrower water in shallower beds. */
	depthM: number;
	/** The banks climb from the water to their tops over this distance: what the light catches. */
	bankMm: number;
	/**
	 * The land falls this far toward a watercourse across its valley, which reaches this far
	 * from the banks of the widest water, and this share as far from a thread's or along a dry
	 * valley: wide water lies in a wide valley.
	 */
	valleyDropM: number;
	valleyMm: number;
	valleyNarrowest: number;
	/**
	 * A river that has crossed low ground runs far below the plain. Its valley is wider there, by one
	 * usual width for each time this many meters that the water lies too low. Otherwise the river
	 * would run in a trench.
	 */
	valleyWidensM: number;
	/**
	 * Through high ground a valley narrows to a gorge: it is half as wide where the ground
	 * stands this far over the banks, and narrower again the higher it stands, so peaks beside
	 * a course keep their shape.
	 */
	gorgeM: number;
	/**
	 * A valley starts above its watercourse's source, where this share of a source's flow has
	 * gathered, and deepens down to the source: dry valleys crease the land between rivers.
	 */
	valleyFlowShare: number;
	/**
	 * Ground cover keeps this far clear of the banks of the widest water, and less far from
	 * narrower water, as its valley narrows.
	 */
	clearMm: number;
	/** The water of low ground that holds it (PLAN D146). */
	marsh: MarshGenerator;
}

/** What a marsh makes of the rivers through it, and what water stands in it. */
export interface MarshGenerator {
	/** A marsh gives its streams this much more flow for its rain than dry ground does. */
	flow: number;
	/** A river narrows to this share of its width in a marsh. */
	riverShare: number;
	/** The spacing of the points a marsh drains between, and how far each is moved, as a share of the spacing. */
	spacingMm: number;
	jitter: number;
	/**
	 * How much the cost of crossing the ground varies, as a multiple of the least cost. Water takes
	 * the cheapest way out, so uneven ground makes creeks wind and join.
	 */
	unevenness: number;
	/** How much the cost of leaving the marsh varies along a bank, in spacings. It makes creeks share mouths. */
	bankUnevenness: number;
	/** Points this near a river drain straight into it, as a share of the spacing. */
	besideRiver: number;
	/** A creek is drawn where at least this many points drain through it. */
	creekPoints: number;
	/**
	 * A creek's width: at its head, at the next point, and per square root of the further points
	 * that drain into it. It is at most `widestMm`, and at most `ofRiver` of the width of the river
	 * it drains to.
	 */
	headMm: number;
	creekMm: number;
	widthOfRootPoints: number;
	widestMm: number;
	ofRiver: number;
	/** How far creeks swing from side to side and how long their bends are, for wide and fine bends. */
	swing: { mm: number; wavelengthMm: number };
	finerSwing: { mm: number; wavelengthMm: number };
	/** The share of points without a creek that hold a pond, how much it varies, and the size of the patches it varies in. */
	pondShare: number;
	pondPatchiness: number;
	pondPatchMm: number;
	/** The narrowest and widest pond, and the distance over which ponds turn the same way. Most ponds are small. */
	smallestPondMm: number;
	pondMm: number;
	pondLieMm: number;
	/** The share of creeks that begin in a pond, and the widest such pond. */
	headPondShare: number;
	headPondMm: number;
}

export const watercourseGenerator: WatercourseGenerator = {
	windFromDeg: 270,
	raininess: 0.9,
	rainShadow: 0.5,
	evaporation: 0.5,
	rainBelts: 0.3,
	inlandDrying: 0.005,
	parchedRain: 0.35,
	soakingRain: 1,
	moistureBlendMm: 3,
	moisturePatchiness: 0.25,
	moisturePatchMm: 8,
	flowOfRain: 0.2,
	highlandFlow: 4,
	sourceFlow: 12,
	widthOfRootFlow: 0.03,
	widestMm: 0.6,
	spotsTried: 6,
	jitter: 0.6,
	tiltMPerMm: 20,
	lieM: 300,
	lieWavelengthMm: 24,
	meanderMm: 0.55,
	meanderWavelengthMm: 8,
	meanderBends: 3,
	meanderConfined: 2,
	wiggleMm: 0.5,
	seekMm: 0.6,
	smoothM: 80,
	ruggedM: 350,
	plainM: 500,
	highlandM: 1_500,
	widthVariation: 0.25,
	widthWavelengthMm: 2,
	stepMm: 0.2,
	depthM: 120,
	bankMm: 0.4,
	valleyDropM: 80,
	valleyMm: 2,
	valleyNarrowest: 0.45,
	valleyWidensM: 70,
	gorgeM: 500,
	valleyFlowShare: 0.2,
	clearMm: 0.4,
	marsh: {
		flow: 5,
		riverShare: 0.7,
		spacingMm: 1.15,
		jitter: 0.6,
		unevenness: 2.6,
		bankUnevenness: 2.5,
		besideRiver: 0.85,
		creekPoints: 3,
		headMm: 0.035,
		creekMm: 0.07,
		widthOfRootPoints: 0.036,
		widestMm: 0.26,
		ofRiver: 0.85,
		swing: { mm: 0.75, wavelengthMm: 2.3 },
		finerSwing: { mm: 0.34, wavelengthMm: 0.95 },
		pondShare: 0.68,
		pondPatchiness: 0.96,
		pondPatchMm: 7,
		smallestPondMm: 0.16,
		pondMm: 0.82,
		pondLieMm: 14,
		headPondShare: 0.3,
		headPondMm: 0.6,
	},
};
