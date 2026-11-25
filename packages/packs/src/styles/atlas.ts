// Atlas: the same lit surface as Ink, in natural color. The ground is toned by how wet and how
// high it is: green where rain falls, sand where it does not, paling to bare rock on the
// heights. Forest is a darker green grain, low ground a damp one, and water runs from a pale
// shelf to a deep blue. Tilt, light and grain are Ink's, so a map keeps its shape between the
// two and changes only in tone.
import { inkStyle } from './ink';
import type { StylePack } from './types';

const { terrain: ink } = inkStyle;

export const atlasStyle: StylePack = {
	id: 'builtin:atlas',
	name: 'Atlas',
	palette: {
		light: {
			paper: '#e2d5ae',
			'land-wet': '#8fae7b',
			'land-cold': '#c2bca6',
			'land-cold-wet': '#93a08c',
			'land-hot': '#efcb85',
			'land-hot-wet': '#6fa35c',
			snow: '#f8fafc',
			'water-shallow': '#8fc4dc',
			'water-deep': '#356a9c',
			coast: '#1d4560',
			'relief-shadow': '#3a3644',
			'relief-light': '#fffbe9',
			'relief-tint': '#f3efe6',
			'cover-canopy': '#3f6e49',
			'cover-canopy-dry': '#7f8a4c',
			'cover-canopy-cold': '#3d5a52',
			'cover-canopy-hot': '#2f7a3a',
			'relief-low': '#6d9c8b',
			'relief-low-dry': '#c9b98a',
			'relief-low-cold': '#93a3a6',
			'relief-low-hot': '#5a9a6a',
			'sea-ice': '#dce8f0',
			'relief-edge': '#2b2620',
		},
		dark: {
			paper: '#5d553f',
			'land-wet': '#33503a',
			'land-cold': '#444b4f',
			'land-cold-wet': '#3b4741',
			'land-hot': '#7d6635',
			'land-hot-wet': '#2b5a31',
			snow: '#c5ccd3',
			'water-shallow': '#1d4257',
			'water-deep': '#0b1b2c',
			coast: '#040a11',
			'relief-shadow': '#07080b',
			'relief-light': '#a9a487',
			'relief-tint': '#7d7b76',
			'cover-canopy': '#142a1c',
			'cover-canopy-dry': '#343a1d',
			'cover-canopy-cold': '#14262a',
			'cover-canopy-hot': '#0f3118',
			'relief-low': '#234744',
			'relief-low-dry': '#4c4632',
			'relief-low-cold': '#3a4a50',
			'relief-low-hot': '#1f4a34',
			'sea-ice': '#a9bac6',
			'relief-edge': '#000000',
		},
	},
	terrain: {
		...ink,
		shadow: { color: 'relief-shadow', opacity: 0.55 },
		highlight: { color: 'relief-light', opacity: 0.22 },
		wet: { color: 'land-wet', opacity: 1 },
		snow: { ...ink.snow, opacity: 0.95 },
		ice: { ...ink.ice, opacity: 0.88 },
		tint: { color: 'relief-tint', opacity: 0.85, fullM: ink.tint.fullM },
		canopy: { ...ink.canopy, color: 'cover-canopy', opacity: 0.7 },
		flat: { ...ink.flat, color: 'relief-low', opacity: 0.55 },
		edge: { ...ink.edge, color: 'relief-edge', opacity: 0.7 },
		water: { ...ink.water, shallow: 'water-shallow', deep: 'water-deep' },
		coast: { ...ink.coast, color: 'coast', opacity: 0.85 },
		grain: { ...ink.grain, strength: 0.04 },
	},
	cover: inkStyle.cover,
};
