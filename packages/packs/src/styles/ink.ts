// Ink: professional monochrome cartography as one lit surface. Land is paper, washed where
// slopes turn from the light and edged where the ground folds out of sight; water is a tone
// that deepens with the sea floor, and the coast is the lit bank and the dark line where it
// meets the water. Nothing natural is drawn as a stroke. Sizes are paper millimeters.
import type { ColorRole, Tone } from '@map/scene';
import type { Palette } from './palette';
import type { CoverTreatment } from './treatments';

export interface StylePack {
	id: string;
	palette: Palette;
	terrain: TerrainStyle;
	/** Treatment per cover class id; a class the style doesn't list is not drawn. */
	cover: Record<string, CoverTreatment>;
}

/** How the surface is shown: tilted toward the viewer, washed with light and shadow, edged. */
export interface TerrainStyle {
	/** The tilt: how far each kilometer of height lifts the ground up the page. */
	liftMmPerKm: number;
	/**
	 * The one light that shades everything drawn: the compass bearing it comes from, in
	 * degrees, and how high it stands, as its height over its distance along the ground. The
	 * terrain is seen tilted from the south, so light from the west and a little toward the
	 * viewer lights west faces, leaves east faces in shadow, and catches the faces seen most.
	 */
	light: { fromDeg: number; rise: number };
	/** How strongly slopes catch the light, relative to how steep the tilt draws them. */
	shading: number;
	/** The wash on slopes turned from the light. */
	shadow: Tone;
	/** The wash on slopes turned to the light. */
	highlight: Tone;
	/** A wash that deepens with height, full at `fullM`: high ground reads as one mass. */
	tint: Tone & { fullM: number };
	/**
	 * Tree cover in the surface: mounds `grainMm` apart, toned and lit (`relief` is how strongly
	 * a mound catches the light).
	 */
	canopy: Tone & { grainMm: number; relief: number };
	/** Low ground (lowland) in the surface: a plain tone. */
	flat: Tone;
	/** Cover fades in over this distance from the edge of what was painted. */
	coverEdgeMm: number;
	/**
	 * The edge of cover wanders inward from what was painted by up to this far, in bays this
	 * long: a forest keeps the shape it was given without keeping the brush's outline.
	 */
	coverWanderMm: number;
	coverWanderWavelengthMm: number;
	/**
	 * Cover thins out on steep ground and stops where the tilt lifts the ground this much per
	 * distance across it: slopes that steep are drawn stretched, and bare.
	 */
	coverSteepest: number;
	/**
	 * The dark edge under a silhouette, where ground stands against what lies behind it: it
	 * makes peaks read as sharp. It runs this far down the page from the silhouette.
	 */
	edge: Tone & { widthMm: number };
	/** Water: `shallow` where it has no depth, deepening to `deep` at this depth and below. */
	water: { shallow: ColorRole; deep: ColorRole; deepAtM: number };
	/**
	 * The dark line on the water along a bank, where land meets it: what draws the coast. Full
	 * where the bank faces away from the light, reaching this far out; where the bank faces the
	 * light it keeps `litShare` of that, in strength and in reach. Both banks of a watercourse
	 * lay theirs, so a stream narrower than the line is drawn as a line.
	 */
	coast: Tone & { widthMm: number; litShare: number };
}

export const inkStyle: StylePack = {
	id: 'builtin:ink',
	palette: {
		light: {
			paper: '#fdfcfa',
			'water-shallow': '#dfe5ea',
			'water-deep': '#c5ced6',
			coast: '#23262b',
			'relief-shadow': '#2b2e33',
			'relief-light': '#ffffff',
			'relief-tint': '#8f8b84',
			'cover-canopy': '#7f837d',
			'relief-low': '#b5b8b2',
			'relief-edge': '#1b1c1e',
		},
		dark: {
			paper: '#30333a',
			'water-shallow': '#1b1e23',
			'water-deep': '#0e1013',
			coast: '#000000',
			'relief-shadow': '#06070a',
			'relief-light': '#555a64',
			'relief-tint': '#40434b',
			'cover-canopy': '#131518',
			'relief-low': '#25303a',
			'relief-edge': '#000000',
		},
	},
	terrain: {
		liftMmPerKm: 1.4,
		light: { fromDeg: 255, rise: 1.05 },
		shading: 1,
		shadow: { color: 'relief-shadow', opacity: 0.72 },
		highlight: { color: 'relief-light', opacity: 0.7 },
		tint: { color: 'relief-tint', opacity: 0.18, fullM: 4_000 },
		canopy: {
			color: 'cover-canopy',
			opacity: 0.4,
			grainMm: 0.42,
			relief: 0.5,
		},
		flat: { color: 'relief-low', opacity: 0.5 },
		coverEdgeMm: 0.3,
		coverWanderMm: 1.2,
		coverWanderWavelengthMm: 4,
		coverSteepest: 0.8,
		edge: { color: 'relief-edge', opacity: 0.6, widthMm: 0.12 },
		water: { shallow: 'water-shallow', deep: 'water-deep', deepAtM: 3_000 },
		coast: { color: 'coast', opacity: 0.8, widthMm: 0.2, litShare: 0.45 },
	},
	cover: {
		forest: { density: 1 },
		woodland: { density: 0.3 },
	},
};
