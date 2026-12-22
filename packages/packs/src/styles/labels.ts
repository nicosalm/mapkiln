// How names are set on the map (PLAN D80, D81, D83): in the world's typeface, Kiln Sans until it
// chooses (the owner's pick of three rendered side by side, 2026-11-27), in the style of it its
// class asks for, each with a halo of the paper round it, so a name reads on any ground: a
// settlement's in the marks' ink beside its mark, a river's in the water's ink spaced out along
// its course, a road's compact beside it (the owner's pick of three renders, 2026-11-28), and an
// area's across it on one gentle arc, spaced out in capitals over land and in italic over water
// (the owner's pick of three renders, 2026-11-28), a sea's, a realm's and a land's set before
// any other (the owner's call, the same day). A small range's, forest's, lake's, island's or
// road's name is set smaller where it has no room, down to 5 pt, and then runs on past its ends
// (the owner's pick of three renders, the same day): it shows once a view is close enough to
// read it. Ink and Atlas set names alike; only the colors differ.
import type { AreaLabelStyle, LabelStyle, LineLabelStyle, PointLabelStyle } from './types';

const HALO: PointLabelStyle['halo'] = { color: 'symbol-halo', widthMm: 0.3, opacity: 0.85 };

/** Names set larger for a view from afar have a halo as much wider, so they stand clear of the peaks under them. */
const AFAR_HALO_MM = 0.55;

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
	halo: HALO,
	sides: ['above', 'below'],
	gapMm: 0.55,
	repeatMm: 120,
	steepest: 20,
	rank: 1,
};

const WATER_HALO: PointLabelStyle['halo'] = { ...HALO, color: 'water-shallow' };

/**
 * Water's names, in italic in the water's ink, with a halo of the shallows: lost over the shelf,
 * where the ink reads on its own, it keeps a name clear of the deep, which may be nearly as dark.
 */
const WATER: Pick<AreaLabelStyle, 'face' | 'capitals' | 'color' | 'halo'> = {
	face: 'italic',
	capitals: false,
	color: 'water-ink',
	halo: WATER_HALO,
};

/** A sea lane's name, beside it as a road's is, in the water's italic and ink. */
const SEA_LANE: LineLabelStyle = {
	...ROAD,
	face: WATER.face,
	color: WATER.color,
	halo: WATER_HALO,
};

/** Land's names, spaced out in capitals over the ground they name, each with a halo of the paper. */
const LAND: Pick<AreaLabelStyle, 'capitals' | 'halo'> = { capitals: true, halo: HALO };

/** How small the name of a range, a forest, a lake or an island is set, and how close its spacing, where its area has no room for it. */
const SMALL_AREA: AreaLabelStyle['smallest'] = { sizePt: 5, trackingEm: 0.05, runsOn: true };

/** A settlement's name is set larger and heavier the larger the settlement; a landmark's in italic. */
export const LABELS: LabelStyle = {
	points: {
		capital: { face: 'semibold', sizePt: 9.5, color: 'symbol', halo: HALO, rank: 0 },
		city: { face: 'medium', sizePt: 8.5, color: 'symbol', halo: HALO, rank: 1 },
		town: { face: 'regular', sizePt: 7.5, color: 'symbol', halo: HALO, rank: 2 },
		village: { face: 'regular', sizePt: 6.5, color: 'symbol', halo: HALO, rank: 3 },
		landmark: { face: 'italic', sizePt: 6.5, color: 'symbol', halo: HALO, rank: 4 },
	},
	lines: {
		watercourse: {
			face: 'italic',
			sizePt: 7.5,
			trackingEm: 0.3,
			leastTrackingEm: 0.1,
			color: 'water-ink',
			halo: HALO,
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
		hills: {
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
			rank: 6,
		},
		plateau: {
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
			rank: 6,
		},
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
		woodland: {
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
			rank: 8,
		},
		farmland: {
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
			rank: 8,
		},
		dunes: {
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
			rank: 8,
		},
		marsh: {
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
		},
		lowland: {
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
		},
	},
	gapMm: 0.5,
	spacingMm: 0.8,
	overview: {
		areas: {
			landmass: {
				rank: 0,
				face: 'medium',
				sizePt: { least: 14, most: 26 },
				trackingEm: { least: 0.2, most: 0.8 },
				smallest: AFAR_SMALLEST,
				halo: { ...HALO, widthMm: AFAR_HALO_MM },
			},
			sea: {
				rank: 1,
				sizePt: { least: 14, most: 22 },
				smallest: AFAR_SMALLEST,
				halo: { ...WATER_HALO, widthMm: AFAR_HALO_MM },
			},
			realm: {
				rank: 2,
				face: 'semibold',
				sizePt: { least: 14, most: 16 },
				trackingEm: { least: 0.15, most: 0.4 },
				smallest: { ...AFAR_SMALLEST, runsOn: true },
				halo: { ...HALO, widthMm: AFAR_HALO_MM },
			},
		},
		spacingMm: 3,
	},
};
