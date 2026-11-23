// Ink: professional monochrome cartography. A crisp coast over a faint water tone, with
// engraved-style water lining that thins and spreads out to sea, and terrain seen slightly
// tilted: lit, shaded and outlined in ink where it folds out of sight. Sizes are paper
// millimeters. Line tones are opaque pre-mixed inks, never transparency, so overlapping
// segments never darken; terrain shading is the one soft tone, laid once over the land.
import type { Palette } from './palette';
import type { AreaTreatment } from './treatments';

export interface EchoLine {
	offsetMm: number;
	widthMm: number;
	/** Closing radius: bridges inlets narrower than this, so outer lines run smoother. */
	smoothingMm: number;
}

export interface StylePack {
	id: string;
	palette: Palette;
	coastWidthMm: number;
	echoLines: EchoLine[];
	echoWobbleMm: number;
	echoWobbleWavelengthMm: number;
	echoSimplifyMm: number;
	terrain: TerrainStyle;
	/** Treatment per cover class id; a class the style doesn't list is not drawn. */
	cover: Record<string, AreaTreatment>;
}

/** How the terrain is shown: tilted toward the viewer, lit, and outlined. */
export interface TerrainStyle {
	/** The tilt: how far each kilometer of height lifts the ground up the page. */
	liftMmPerKm: number;
	/** How strongly slopes catch the light: the shading's vertical exaggeration. */
	shadingExaggeration: number;
	/** Opacity of ink in the deepest shadow. */
	shadowOpacity: number;
	/** Ink outlines where the terrain folds out of sight. */
	outlineWidthMm: number;
	/** Outline fragments shorter than this are specks, not shapes, and are dropped. */
	minOutlineMm: number;
}

/**
 * The symbol scale: how large each kind of mark is on paper, largest to smallest. Symbols are
 * not to scale with the world, but they are to scale with one another and with the terrain:
 * a tree is a small mark that forests are filled with, standing on mountains far larger.
 */
const SYMBOL_MM = {
	/** Length of a marsh stroke. */
	reed: 0.8,
	/** Diameter of a tree crown, in forest and woodland alike. */
	crown: 0.56,
} as const;

/** Line weights, boldest to finest; smaller symbols take finer lines. */
const LINE_MM = {
	coast: 0.34,
	terrain: 0.14,
	reed: 0.085,
	crown: 0.055,
} as const;

/** How closely marks are set, as spacing per symbol size; below 1 they overlap. */
const PACKING = {
	/** Crowns in a forest canopy: each half hides the one behind it. */
	canopy: 0.6,
	/** Marsh: tufts with open ground between. */
	spaced: 1.2,
	/** Open woodland: trees stand apart. */
	scattered: 1.9,
} as const;

/** Every mark keeps this far inside its area's edge, and this far clear of rivers. */
const EDGE_MARGIN_MM = 0.25;
const RIVER_GAP_MM = 0.3;

export const inkStyle: StylePack = {
	id: 'builtin:ink',
	palette: {
		light: {
			paper: '#fdfcfa',
			water: '#f2f4f5',
			ink: '#1b1c1e',
			'ink-soft': '#717274',
			'ink-faint': '#bcbebf',
			shade: '#dcdad5',
		},
		dark: {
			paper: '#202226',
			water: '#17191c',
			ink: '#ebe8e1',
			'ink-soft': '#969592',
			'ink-faint': '#4c4d4d',
			shade: '#33353a',
		},
	},
	coastWidthMm: LINE_MM.coast,
	echoLines: [
		{ offsetMm: 0.85, widthMm: 0.18, smoothingMm: 1.2 },
		{ offsetMm: 1.85, widthMm: 0.15, smoothingMm: 2 },
		{ offsetMm: 3.05, widthMm: 0.12, smoothingMm: 2.8 },
		{ offsetMm: 4.5, widthMm: 0.1, smoothingMm: 3.6 },
	],
	echoWobbleMm: 0.06,
	echoWobbleWavelengthMm: 8,
	echoSimplifyMm: 0.3,
	terrain: {
		liftMmPerKm: 1.2,
		shadingExaggeration: 10,
		shadowOpacity: 0.6,
		outlineWidthMm: LINE_MM.terrain,
		minOutlineMm: 0.4,
	},
	cover: {
		forest: {
			kind: 'trees',
			crownMm: SYMBOL_MM.crown,
			spacingMm: SYMBOL_MM.crown * PACKING.canopy,
			trunkOfCrown: 0,
			lineWidthMm: LINE_MM.crown,
			edgeMarginMm: EDGE_MARGIN_MM,
			riverGapMm: RIVER_GAP_MM,
		},
		woodland: {
			kind: 'trees',
			crownMm: SYMBOL_MM.crown,
			spacingMm: SYMBOL_MM.crown * PACKING.scattered,
			trunkOfCrown: 0.4,
			lineWidthMm: LINE_MM.crown,
			edgeMarginMm: EDGE_MARGIN_MM,
			riverGapMm: RIVER_GAP_MM,
		},
		marsh: {
			kind: 'reeds',
			lengthMm: SYMBOL_MM.reed,
			spacingMm: SYMBOL_MM.reed * PACKING.spaced,
			lineWidthMm: LINE_MM.reed,
			edgeMarginMm: EDGE_MARGIN_MM,
			riverGapMm: RIVER_GAP_MM,
		},
	},
};
