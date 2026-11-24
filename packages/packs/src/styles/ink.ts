// Ink: professional monochrome cartography as one lit surface. Land is paper, washed where
// slopes turn from the light and edged where the ground folds out of sight; water is a tone
// that deepens with the sea floor, and the coast is the lit bank and the dark line where it
// meets the water. Nothing natural is drawn as a stroke. Sizes are paper millimeters.
import type { StylePack } from './types';

export const inkStyle: StylePack = {
	id: 'builtin:ink',
	name: 'Ink',
	palette: {
		light: {
			paper: '#fdfcfa',
			'land-wet': '#8d948b',
			'water-shallow': '#dfe5ea',
			'water-deep': '#c5ced6',
			coast: '#23262b',
			'relief-shadow': '#2b2e33',
			'relief-light': '#ffffff',
			'relief-tint': '#8f8b84',
			'cover-canopy': '#7f837d',
			'cover-canopy-dry': '#8f8f86',
			'relief-low': '#b5b8b2',
			'relief-low-dry': '#cfccc3',
			'relief-edge': '#1b1c1e',
		},
		dark: {
			paper: '#30333a',
			'land-wet': '#141a1c',
			'water-shallow': '#1b1e23',
			'water-deep': '#0e1013',
			coast: '#000000',
			'relief-shadow': '#06070a',
			'relief-light': '#555a64',
			'relief-tint': '#40434b',
			'cover-canopy': '#131518',
			'cover-canopy-dry': '#1b1b1a',
			'relief-low': '#1c2a38',
			'relief-low-dry': '#262422',
			'relief-edge': '#000000',
		},
	},
	terrain: {
		liftMmPerKm: 1.4,
		light: { fromDeg: 255, rise: 1.05 },
		shading: 1,
		hardness: 0.5,
		shadow: { color: 'relief-shadow', opacity: 0.72 },
		highlight: { color: 'relief-light', opacity: 0.7 },
		wet: { color: 'land-wet', opacity: 0.06 },
		tint: { color: 'relief-tint', opacity: 0.18, fullM: 4_000 },
		canopy: {
			color: 'cover-canopy',
			dry: 'cover-canopy-dry',
			opacity: 0.4,
			grainMm: 0.42,
			relief: 0.5,
		},
		flat: { color: 'relief-low', dry: 'relief-low-dry', opacity: 0.5 },
		coverEdgeMm: 0.3,
		coverWanderMm: 1.2,
		coverWanderWavelengthMm: 4,
		coverSteepest: 0.8,
		edge: { color: 'relief-edge', opacity: 0.6, widthMm: 0.12 },
		water: {
			shallow: 'water-shallow',
			deep: 'water-deep',
			deepAtM: 3_000,
			bands: 5,
			wander: 0.35,
			wanderMm: 5,
		},
		coast: { color: 'coast', opacity: 0.8, widthMm: 0.2, litShare: 0.45 },
		grain: { strength: 0.02, sizeMm: 1.4 },
	},
	cover: {
		forest: { density: 1 },
		woodland: { density: 0.3 },
	},
};
