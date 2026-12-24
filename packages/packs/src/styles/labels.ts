// How names are set on the map (PLAN D80, D81, D83): in the world's typeface, Kiln Sans until it
// chooses (the owner's pick of three rendered side by side, 2026-11-27), in the style of it its
// class asks for, each with a halo of the paper round it, so a name reads on any ground and is
// stroked as heavily for its size as any other (2026-12-23): a
// settlement's in the marks' ink beside its mark, a river's in the water's ink spaced out along
// its course, a road's compact beside it (the owner's pick of three renders, 2026-11-28), and an
// area's across it on one gentle arc, spaced out in capitals over land and in italic over water
// (the owner's pick of three renders, 2026-11-28), a sea's, a realm's and a land's set before
// any other (the owner's call, the same day). A small range's, forest's, lake's, island's or
// road's name is set smaller where it has no room, down to 5 pt, and then runs on past its ends
// (the owner's pick of three renders, the same day): it shows once a view is close enough to
// read it. Ink and Atlas set names alike; only the colors differ.
import type { AreaLabelStyle, LabelStyle, LineLabelStyle, PointLabelStyle } from './types';

/** The room a name keeps round its letters, and what one set for a view from afar keeps. */
const CLEAR_MM = 0.3;
const AFAR_CLEAR_MM = 0.55;
/** From afar every name is level: they read as one set, and a realm's flag sits flush with its name. */
const AFAR_LEVEL = { bend: 0, steepest: 0 } as const;
/** The halo of a name over land: the paper's. */
const PAPER: Pick<PointLabelStyle, 'halo' | 'clearMm'> = {
	halo: 'symbol-halo',
	clearMm: CLEAR_MM,
};

/** The smallest a name is set for a view from afar: still read on a laptop's screen with the whole world in view. */
const AFAR_SMALLEST: NonNullable<AreaLabelStyle['smallest']> = {
	sizePt: 13,
	trackingEm: 0.05,
	runsOn: false,
};

/** A road's name, and a trail's, beside it in the marks' ink: compact, where a river's is spaced out. */
const ROAD: LineLabelStyle = {
	face: 'regular',
	sizePt: 5.5,
	smallestPt: 5,
	runOnMm: 8,
	trackingEm: 0.06,
	color: 'symbol',
	...PAPER,
	sides: ['above', 'below'],
	gapMm: 0.55,
	repeatMm: 120,
	steepest: 20,
	rank: 1,
};

/**
 * Water's names, in italic in the water's ink, with a halo of the shallows: lost over the shelf,
 * where the ink reads on its own, it keeps a name clear of the deep, which may be nearly as dark.
 */
const WATER: Pick<AreaLabelStyle, 'face' | 'capitals' | 'color' | 'halo' | 'clearMm'> = {
	face: 'italic',
	capitals: false,
	color: 'water-ink',
	halo: 'water-shallow',
	clearMm: CLEAR_MM,
};

/** A sea lane's name, beside it as a road's is, in the water's italic and ink. */
const SEA_LANE: LineLabelStyle = {
	...ROAD,
	face: WATER.face,
	color: WATER.color,
	halo: WATER.halo,
};

/** Land's names, spaced out in capitals over the ground they name, each with a halo of the paper. */
const LAND: Pick<AreaLabelStyle, 'capitals' | 'halo' | 'clearMm'> = { capitals: true, ...PAPER };

/** How small the name of a range, a forest, a lake or an island is set, and how close its spacing, where its area has no room for it. */
const SMALL_AREA: AreaLabelStyle['smallest'] = { sizePt: 5, trackingEm: 0.05, runsOn: true };

/** A small area of ground, by its relief or its cover: hills or a wood. */
const GROUND: Omit<AreaLabelStyle, 'rank'> = {
	...LAND,
	face: 'regular',
	sizePt: { least: 6, most: 7.5 },
	extentMm: { least: 15, most: 80 },
	trackingEm: { least: 0.2, most: 0.6 },
	spread: 0.5,
	bend: 0.1,
	steepest: 0.85,
	insetMm: 0.3,
	smallest: SMALL_AREA,
	color: 'symbol',
};

/** Low ground, in italic and set after every other area's name. */
const LOW_GROUND: AreaLabelStyle = {
	...LAND,
	face: 'italic',
	capitals: false,
	sizePt: { least: 6, most: 7.5 },
	extentMm: { least: 15, most: 80 },
	trackingEm: { least: 0.05, most: 0.3 },
	spread: 0.5,
	bend: 0.08,
	steepest: 0.3,
	insetMm: 0.3,
	smallest: SMALL_AREA,
	color: 'symbol',
	rank: 9,
};

/** A settlement's name is set larger and heavier the larger the settlement; a landmark's in italic. */
export const LABELS: LabelStyle = {
	points: {
		capital: { face: 'semibold', sizePt: 9.5, color: 'symbol', ...PAPER, rank: 0 },
		city: { face: 'medium', sizePt: 8.5, color: 'symbol', ...PAPER, rank: 1 },
		town: { face: 'regular', sizePt: 7.5, color: 'symbol', ...PAPER, rank: 2 },
		village: { face: 'regular', sizePt: 6.5, color: 'symbol', ...PAPER, rank: 3 },
		landmark: { face: 'italic', sizePt: 6.5, color: 'symbol', ...PAPER, rank: 4 },
	},
	lines: {
		watercourse: {
			face: 'italic',
			sizePt: 7.5,
			trackingEm: 0.3,
			leastTrackingEm: 0.1,
			color: 'water-ink',
			...PAPER,
			sides: ['above', 'below'],
			gapMm: 0.35,
			repeatMm: 120,
			steepest: 20,
			rank: 0,
		},
		road: ROAD,
		trail: ROAD,
		railroad: ROAD,
		'sea-lane': SEA_LANE,
	},
	areas: {
		sea: {
			...WATER,
			sizePt: { least: 7.5, most: 15 },
			extentMm: { least: 15, most: 100 },
			trackingEm: { least: 0.15, most: 0.5 },
			spread: 0.5,
			bend: 0.05,
			steepest: 0.1,
			insetMm: 1,
			leads: true,
			rank: 0,
		},
		realm: {
			...LAND,
			face: 'medium',
			sizePt: { least: 9, most: 14 },
			extentMm: { least: 20, most: 120 },
			trackingEm: { least: 0.3, most: 1.1 },
			spread: 0.6,
			bend: 0.05,
			steepest: 0.15,
			insetMm: 1,
			color: 'area-ink',
			leads: true,
			rank: 1,
		},
		landmass: {
			...LAND,
			face: 'regular',
			sizePt: { least: 7, most: 16 },
			extentMm: { least: 10, most: 150 },
			trackingEm: { least: 0.1, most: 0.8 },
			spread: 0.5,
			bend: 0.05,
			steepest: 0.3,
			insetMm: 0.5,
			smallest: SMALL_AREA,
			color: 'symbol',
			leads: true,
			rank: 2,
		},
		lake: {
			...WATER,
			sizePt: { least: 6.5, most: 9 },
			extentMm: { least: 8, most: 50 },
			trackingEm: { least: 0.04, most: 0.25 },
			spread: 0.55,
			bend: 0.08,
			steepest: 0.85,
			insetMm: 0.5,
			smallest: SMALL_AREA,
			rank: 3,
		},
		mountains: {
			...LAND,
			face: 'medium',
			sizePt: { least: 6.5, most: 9 },
			extentMm: { least: 15, most: 80 },
			trackingEm: { least: 0.2, most: 0.8 },
			spread: 0.55,
			bend: 0.1,
			steepest: 0.85,
			insetMm: 0.3,
			smallest: SMALL_AREA,
			color: 'symbol',
			rank: 4,
		},
		forest: {
			...LAND,
			face: 'regular',
			sizePt: { least: 6.5, most: 8.5 },
			extentMm: { least: 15, most: 80 },
			trackingEm: { least: 0.2, most: 0.6 },
			spread: 0.5,
			bend: 0.1,
			steepest: 0.85,
			insetMm: 0.3,
			smallest: SMALL_AREA,
			color: 'symbol',
			rank: 5,
		},
		hills: { ...GROUND, rank: 6 },
		plateau: { ...GROUND, rank: 6 },
		area: {
			...LAND,
			face: 'regular',
			sizePt: { least: 6.5, most: 8.5 },
			extentMm: { least: 15, most: 80 },
			trackingEm: { least: 0.25, most: 0.8 },
			spread: 0.55,
			bend: 0.05,
			steepest: 0.3,
			insetMm: 0.5,
			overflow: 0.5,
			color: 'area-ink',
			rank: 7,
		},
		woodland: { ...GROUND, rank: 8 },
		farmland: { ...GROUND, rank: 8 },
		dunes: { ...GROUND, rank: 8 },
		marsh: LOW_GROUND,
		lowland: LOW_GROUND,
	},
	halo: { ofEm: 0.1, leastMm: 0.2, mostMm: 0.55 },
	gapMm: 0.5,
	spacingMm: 0.8,
	overview: {
		flag: { heightMm: 7.5, gapMm: 1.6 },
		areas: {
			landmass: {
				rank: 0,
				...AFAR_LEVEL,
				face: 'medium',
				sizePt: { least: 14, most: 26 },
				trackingEm: { least: 0.2, most: 0.8 },
				smallest: AFAR_SMALLEST,
				clearMm: AFAR_CLEAR_MM,
			},
			sea: {
				rank: 1,
				...AFAR_LEVEL,
				sizePt: { least: 14, most: 22 },
				smallest: AFAR_SMALLEST,
				clearMm: AFAR_CLEAR_MM,
			},
			realm: {
				rank: 2,
				face: 'semibold',
				// One size, so that they read as one kind.
				sizePt: { least: 15, most: 15 },
				...AFAR_LEVEL,
				trackingEm: { least: 0.15, most: 0.4 },
				smallest: { ...AFAR_SMALLEST, runsOn: true },
				clearMm: AFAR_CLEAR_MM,
			},
		},
		spacingMm: 3,
	},
};
