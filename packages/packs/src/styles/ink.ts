// Ink: professional monochrome cartography as one lit surface. Land is paper, washed where
// slopes turn from the light and edged where the ground folds out of sight; water is a tone
// that deepens with the sea floor, and the coast is the lit bank and the dark line where it
// meets the water. Blue is water's alone: land covers are neutral greys told by how light they
// are. Nothing natural is drawn as a stroke. Sizes are paper millimeters.
import { LABELS } from './labels';
import type {
	BridgeStyle,
	LineStyle,
	PieceStyle,
	SheetStyle,
	StylePack,
	SymbolShape,
} from './types';

/** A mark's ink line is this wide, and a rim of paper this wide stands round its ink on any ground. */
const MARK_LINE_MM = 0.15;
const MARK_RIM_MM = 0.14;

const disc = (radiusMm: number, color: SymbolShape['color'] = 'symbol'): SymbolShape => ({
	kind: 'disc',
	radiusMm,
	color,
});
/** A ring whose line lies about the radius given. */
const ring = (radiusMm: number): SymbolShape => ({
	kind: 'ring',
	radiusMm,
	widthMm: MARK_LINE_MM,
	color: 'symbol',
});
/** The paper under a mark whose ink reaches this far from its point. */
const plate = (inkReachMm: number): SymbolShape => disc(inkReachMm + MARK_RIM_MM, 'symbol-halo');

/** A triangle with its point up, its corners this far from its middle. */
const TRIANGLE_CORNERS = [
	[0, -1],
	[0.866, 0.5],
	[-0.866, 0.5],
] as const;
const triangle = (cornerMm: number, color: SymbolShape['color']): SymbolShape => ({
	kind: 'polygon',
	pointsMm: TRIANGLE_CORNERS.map(([x, y]) => [x * cornerMm, y * cornerMm] as const),
	color,
});
const LANDMARK_CORNER_MM = 0.5;
/** A triangle's rim is as wide at its sides as a round mark's: its corners then stand twice that far out. */
const TRIANGLE_RIM_OF_SIDE = 2;

/**
 * The ten corners of a five-pointed star with one point up, as directions from its middle: a
 * tip, then the inner corner beside it, in turn. An inner corner stands this share of a tip's
 * distance out: that of a star drawn in five straight strokes.
 */
const STAR_CORNERS = [
	[0, -1],
	[0.588, -0.809],
	[0.951, -0.309],
	[0.951, 0.309],
	[0.588, 0.809],
	[0, 1],
	[-0.588, 0.809],
	[-0.951, 0.309],
	[-0.951, -0.309],
	[-0.588, -0.809],
] as const;
const STAR_INNER_OF_TIP = 0.382;
/** A star with its tips this far from its middle. */
const star = (tipMm: number): SymbolShape => ({
	kind: 'polygon',
	pointsMm: STAR_CORNERS.map(([x, y], corner) => {
		const outMm = corner % 2 === 0 ? tipMm : tipMm * STAR_INNER_OF_TIP;
		return [x * outMm, y * outMm] as const;
	}),
	color: 'symbol',
});

/**
 * Settlements by size, each with a design of its own (the owner's picks of renders,
 * 2026-11-26): a village is a dot, a town a ring, a city a ring round a dot, a capital a
 * larger ring round a star. A landmark is a triangle with its point up.
 */
const SYMBOLS: Record<string, readonly SymbolShape[]> = {
	village: [plate(0.26), disc(0.26)],
	town: [plate(0.44), ring(0.44 - MARK_LINE_MM / 2)],
	city: [plate(0.66 + MARK_LINE_MM / 2), ring(0.66), disc(0.27)],
	capital: [plate(0.96 + MARK_LINE_MM / 2), ring(0.96), star(0.72)],
	landmark: [
		triangle(LANDMARK_CORNER_MM + MARK_RIM_MM * TRIANGLE_RIM_OF_SIDE, 'symbol-halo'),
		triangle(LANDMARK_CORNER_MM, 'symbol'),
	],
};

/** A dash this short is a dot: the line's round ends are all there is of it. */
const DOT_MM = 0.001;

/**
 * A road is a pale track between two edges in the marks' ink, told by them from a coast, a
 * river and a trail (Nico's pick of four renders, 2026-12-21); a trail is a fine line in dashes
 * on a rim of paper. A road's two edges together have as much ink as a trail's line, and both
 * routes are about the same width. Over a lake or the sea a road runs in dashes of ink and a trail in sparse dots.
 * A railroad is a fine line with ties across it (Nico's pick of three renders, 2026-12-21), and a
 * sea lane a line of dashes in the water's ink, let through by the water: over shallows and deep
 * alike it is quieter than the names and the coast (2026-12-23).
 */
const ROUTES: Record<string, LineStyle> = {
	road: {
		widthMm: 0.18,
		color: 'symbol-halo',
		rim: { widthMm: 0.06, color: 'symbol' },
		afloat: {
			dashMm: [0.5, 0.4],
			widthMm: 0.14,
			color: 'symbol',
			rim: { widthMm: 0.08, color: 'symbol-halo' },
		},
	},
	trail: {
		widthMm: 0.12,
		color: 'symbol',
		rim: { widthMm: 0.1, color: 'symbol-halo' },
		dashMm: [0.5, 0.3],
		afloat: { dashMm: [DOT_MM, 0.5] },
	},
	railroad: {
		widthMm: 0.1,
		color: 'symbol',
		rim: { widthMm: 0.07, color: 'symbol-halo' },
		ties: { everyMm: 0.8, lengthMm: 0.42, widthMm: 0.07 },
		afloat: { dashMm: [0.5, 0.4] },
	},
	'sea-lane': {
		widthMm: 0.16,
		color: 'water-ink',
		opacity: 0.55,
		onlyAfloat: true,
		afloat: { dashMm: [1.1, 0.7] },
	},
};

/**
 * The sheet a print is laid on (2026-12-02, Nico's pick of three renders): a margin of paper, a
 * hairline along the world's edge, the world's name in spaced capitals at its top left and a bar
 * scale at its bottom left. They stand 100 km in from the line at the design scale, on the
 * editor's grid. A compass rose stands at the top right and a legend at the bottom right
 * (2026-12-22, his picks of five renders and of three).
 */
const SHEET: SheetStyle = {
	marginMm: 6,
	lineMm: 0.3,
	insetMm: 10,
	paper: 'paper',
	ink: 'symbol',
	halo: { color: 'symbol-halo', widthMm: 0.35 },
	title: { face: 'semibold', capMm: 6, trackingEm: 0.2, haloMm: 0.45 },
	subtitle: { face: 'italic', capMm: 3, gapMm: 3.4, haloMm: 0.2 },
	leastCapMm: 1.6,
	// A new world, 4,000 km tall, at 10 km to the millimeter.
	referenceSideMm: 400,
	scaled: { least: 0.5, most: 2 },
	north: {
		northMm: 9.6,
		mainMm: 8,
		minorMm: 5.2,
		cornerMm: 1.9,
		minorCornerMm: 1.5,
		ringMm: 6.2,
		lineMm: 0.25,
		face: 'semibold',
		letterCapMm: 3,
		gapMm: 2.2,
	},
	scale: {
		heightMm: 1.3,
		lineMm: 0.2,
		mostShare: 0.15,
		face: 'regular',
		labelCapMm: 2,
		gapMm: 1.4,
	},
	legend: {
		padMm: 4,
		lineMm: 0.25,
		headFace: 'semibold',
		headCapMm: 2.2,
		headTrackingEm: 0.18,
		headGapMm: 3.4,
		rowMm: 4.8,
		sampleMm: 9,
		gapMm: 2.6,
		face: 'regular',
		capMm: 2.2,
		pieceRowMm: 6.4,
		pieceMm: 7.5,
	},
};

/** Pieces as an engraving: a tint of their color on paper, their shade hatched in the map's ink. */
const PIECES: PieceStyle = {
	material: 'plate',
	sizeMm: 10,
	ink: 'coast',
	lit: {
		light: { sun: '#ffffff', sky: '#f2f3f5', stain: { color: '#ffffff', share: 0.06 } },
		dark: { sun: '#eceef2', sky: '#bcc0c8', stain: { color: '#ffffff', share: 0.02 } },
	},
	label: {
		face: 'semibold',
		lettersMm: 1.15,
		wrapMm: 10,
		leading: 1.08,
		color: 'symbol',
		halo: 'symbol-halo',
		gap: { carved: 0.155, token: 0.255 },
	},
};

/** A bridge's parapets and posts are in the ink of the road's edges, by day and by night (Nico's pick, 2026-12-21). */
const BRIDGE: BridgeStyle = {
	parapetMm: 0.05,
	postMm: 0.14,
	pastMm: 0.28,
	leastMm: 0.8,
	clearMm: 0.9,
	color: 'symbol',
};

export const inkStyle: StylePack = {
	id: 'builtin:ink',
	name: 'Ink',
	palette: {
		light: {
			paper: '#fcfcfb',
			'land-wet': '#90918d',
			'land-cold': '#f6f6f4',
			'land-cold-wet': '#90918d',
			'land-hot': '#fcfcfb',
			'land-hot-wet': '#90918d',
			snow: '#ffffff',
			'water-shallow': '#d4e0e9',
			'water-shallow-cold': '#d4e0e9',
			'water-shallow-hot': '#d4e0e9',
			'water-deep': '#bbc9d6',
			coast: '#23262b',
			'relief-shadow': '#2b2e33',
			'relief-light': '#ffffff',
			'relief-tint': '#8c8c89',
			'relief-tint-cold': '#8c8c89',
			'relief-tint-hot': '#8c8c89',
			'cover-canopy': '#80817d',
			'cover-canopy-dry': '#898986',
			'cover-canopy-cold': '#80817d',
			'cover-canopy-hot': '#80817d',
			'field-leaf': '#dededc',
			'field-grain': '#f3f3f2',
			'field-plowed': '#c9c9c6',
			'field-hedge': '#a5a5a2',
			sand: '#dbdbd9',
			'sand-cold': '#dbdbd9',
			'sand-hot': '#dbdbd9',
			'relief-low': '#b9b9b6',
			'relief-low-dry': '#c3c3c0',
			'relief-low-cold': '#b9b9b6',
			'relief-low-hot': '#b9b9b6',
			'sea-ice': '#eff4f9',
			'relief-edge': '#1b1c1e',
			'realm-1': '#bc4c5c',
			'realm-2': '#d99a2e',
			'realm-3': '#6254bc',
			'realm-4': '#3da199',
			'realm-5': '#5e80c7',
			'realm-6': '#cd682f',
			'realm-7': '#a0377f',
			'realm-8': '#982c35',
			border: '#23262b',
			symbol: '#23262b',
			'symbol-halo': '#fcfcfb',
			'water-ink': '#3c5566',
			'river-ink': '#3c5566',
			'area-ink': '#4a4e55',
			// Only an inked style lays paint (PLAN D129).
			'paint-warm': '#fcfcfb',
			'paint-cool': '#fcfcfb',
			'piece-light': '#ffffff',
			'piece-dark': '#3f4147',
		},
		dark: {
			paper: '#323335',
			'land-wet': '#17181a',
			'land-cold': '#323335',
			'land-cold-wet': '#17181a',
			'land-hot': '#323335',
			'land-hot-wet': '#17181a',
			snow: '#4c5057',
			'water-shallow': '#121f2b',
			'water-shallow-cold': '#121f2b',
			'water-shallow-hot': '#121f2b',
			'water-deep': '#081018',
			coast: '#061a2a',
			'relief-shadow': '#06070a',
			'relief-light': '#595b5e',
			'relief-tint': '#434446',
			'relief-tint-cold': '#434446',
			'relief-tint-hot': '#434446',
			'cover-canopy': '#131416',
			'cover-canopy-dry': '#19191b',
			'cover-canopy-cold': '#131416',
			'cover-canopy-hot': '#131416',
			'field-leaf': '#38393c',
			'field-grain': '#454649',
			'field-plowed': '#242527',
			'field-hedge': '#161719',
			sand: '#48494c',
			'sand-cold': '#48494c',
			'sand-hot': '#48494c',
			'relief-low': '#1d1e20',
			'relief-low-dry': '#212224',
			'relief-low-cold': '#1d1e20',
			'relief-low-hot': '#1d1e20',
			'sea-ice': '#414951',
			'relief-edge': '#000000',
			'realm-1': '#af4f5f',
			'realm-2': '#a17827',
			'realm-3': '#5e54b6',
			'realm-4': '#289895',
			'realm-5': '#497bb3',
			'realm-6': '#9c3b01',
			'realm-7': '#894482',
			'realm-8': '#852843',
			border: '#07080a',
			symbol: '#e7e8ea',
			'symbol-halo': '#141517',
			'water-ink': '#a6bccb',
			'river-ink': '#a6bccb',
			'area-ink': '#bcbec2',
			'paint-warm': '#323335',
			'paint-cool': '#323335',
			'piece-light': '#e4e5e8',
			'piece-dark': '#63656a',
		},
	},
	terrain: {
		liftMmPerKm: 1.4,
		light: { fromDeg: 255, rise: 1.05 },
		shading: 1,
		hardness: 0.9,
		shadow: { color: 'relief-shadow', opacity: 0.72 },
		highlight: { color: 'relief-light', opacity: 0.7 },
		wet: { color: 'land-wet', opacity: 0.06 },
		// Ink has one ground in every climate: its paper, but a shade darker in the cold, so that snow shows on it.
		ground: {
			cold: { dry: 'land-cold', wet: 'land-cold-wet' },
			hot: { dry: 'land-hot', wet: 'land-hot-wet' },
			coldAt: 0.12,
			coolAt: 0.3,
			warmAt: 0.72,
			hotAt: 0.9,
		},
		snow: {
			color: 'snow',
			opacity: 0.85,
			below: 0.15,
			band: 0.05,
			steepest: 3,
			shed: 0.7,
			onTrees: 0.5,
		},
		ice: { color: 'sea-ice', opacity: 0.95, below: 0.085 },
		tint: {
			color: 'relief-tint',
			cold: 'relief-tint-cold',
			hot: 'relief-tint-hot',
			opacity: 0.18,
			fullM: 4_000,
			steepest: 1.6,
			onSteep: 0,
		},
		canopy: {
			color: 'cover-canopy',
			dry: 'cover-canopy-dry',
			cold: 'cover-canopy-cold',
			hot: 'cover-canopy-hot',
			opacity: 0.4,
			grainMm: 0.42,
			relief: 0.275,
			foliage: { ragged: 0.14, clumps: 0.3, toneSpread: 0.1, lit: 0.5 },
		},
		weathering: { gullies: 0.24, gullyMm: 0.85, bumps: 0.09, bumpMm: 0.5 },
		flat: {
			color: 'relief-low',
			dry: 'relief-low-dry',
			cold: 'relief-low-cold',
			hot: 'relief-low-hot',
			opacity: 0.5,
		},
		fields: {
			leaf: 'field-leaf',
			grain: 'field-grain',
			plowed: 'field-plowed',
			hedge: 'field-hedge',
			opacity: 0.8,
			coldCast: 0.35,
			hotCast: 0,
			districtMm: 4.2,
			longMm: 1.15,
			shortMm: 0.6,
			hedgeMm: 0.05,
		},
		dunes: {
			color: 'sand',
			cold: 'sand-cold',
			hot: 'sand-hot',
			opacity: 0.6,
			lengthMm: 0.9,
			relief: 0.09,
			towardDeg: 110,
			edgeMm: 2,
		},
		coverEdgeMm: 0.3,
		coverSteepest: 0.8,
		edge: { color: 'relief-edge', opacity: 0.6, widthMm: 0.12 },
		water: {
			shallow: 'water-shallow',
			cold: 'water-shallow-cold',
			hot: 'water-shallow-hot',
			deep: 'water-deep',
			deepAtM: 3_000,
			bands: 5,
			wander: 0.35,
			wanderMm: 5,
		},
		coast: { color: 'coast', opacity: 0.8, widthMm: 0.2, litShare: 0.45 },
		grain: { strength: 0.02, sizeMm: 1.4 },
		realm: {
			band: 0.34,
			bandMm: 3.4,
			strip: 0.3,
			stripMm: 0.7,
			line: { color: 'border', opacity: 0.75, widthMm: 0.22 },
			colors: [
				'realm-1',
				'realm-2',
				'realm-3',
				'realm-4',
				'realm-5',
				'realm-6',
				'realm-7',
				'realm-8',
			],
		},
	},
	cover: {
		forest: { density: 1 },
		woodland: { density: 0.3 },
		farmland: { density: 1 },
		dunes: { density: 1 },
	},
	symbols: SYMBOLS,
	routes: ROUTES,
	bridge: BRIDGE,
	pieces: PIECES,
	labels: LABELS,
	sheet: SHEET,
};
