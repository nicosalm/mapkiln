// How names are set on the map (PLAN D80): in Kiln Sans, the owner's pick of three typefaces
// rendered side by side (2026-11-27), each in the marks' ink with a halo of their paper round
// it, so a name reads on any ground. Ink and Atlas set names alike; only the colors differ.
import type { LabelStyle, PointLabelStyle } from './types';

const HALO: PointLabelStyle['halo'] = { color: 'symbol-halo', widthMm: 0.3, opacity: 0.85 };

/** A settlement's name is set larger and heavier the larger the settlement; a landmark's in italic. */
export const LABELS: LabelStyle = {
	points: {
		capital: { face: 'kiln-sans-semibold', sizePt: 9.5, color: 'symbol', halo: HALO, rank: 0 },
		city: { face: 'kiln-sans-medium', sizePt: 8.5, color: 'symbol', halo: HALO, rank: 1 },
		town: { face: 'kiln-sans-regular', sizePt: 7.5, color: 'symbol', halo: HALO, rank: 2 },
		village: { face: 'kiln-sans-regular', sizePt: 6.5, color: 'symbol', halo: HALO, rank: 3 },
		landmark: { face: 'kiln-sans-italic', sizePt: 6.5, color: 'symbol', halo: HALO, rank: 4 },
	},
	gapMm: 0.5,
	spacingMm: 0.8,
};
