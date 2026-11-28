// How names are set on the map (PLAN D80, D81): in the world's typeface, Kiln Sans until it
// chooses (the owner's pick of three rendered side by side, 2026-11-27), in the style of it its
// class asks for, each with a halo of the paper round it, so a
// name reads on any ground: a settlement's in the marks' ink beside its mark, a river's in the
// water's ink spaced out along its course, a road's compact beside it (the owner's pick of
// three renders, 2026-11-28). Ink and Atlas set names alike; only the colors differ.
import type { LabelStyle, LineLabelStyle, PointLabelStyle } from './types';

const HALO: PointLabelStyle['halo'] = { color: 'symbol-halo', widthMm: 0.3, opacity: 0.85 };

/** A road's name, and a trail's, beside it in the marks' ink: compact, where a river's is spaced out. */
const ROAD: LineLabelStyle = {
	face: 'regular',
	sizePt: 6,
	trackingEm: 0.04,
	color: 'symbol',
	halo: HALO,
	sides: ['above', 'below'],
	gapMm: 0.3,
	repeatMm: 120,
	steepest: 20,
	rank: 1,
};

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
	},
	gapMm: 0.5,
	spacingMm: 0.8,
};
