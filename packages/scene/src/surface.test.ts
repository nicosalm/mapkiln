import { describe, expect, it } from 'vitest';
import {
	type ClimateField,
	groundSource,
	nearestStretch,
	RIVERS,
	type SeaField,
	SURFACE_MARGIN,
	SURFACE_SAMPLES,
	SURFACE_TILE_CELLS,
	type SurfaceTile,
	TEMPERATE,
	type TileRivers,
} from './ground';
import type { ColorRole, TerrainLook } from './index';
import {
	GRAIN,
	gullyWeights,
	ICE,
	LIT,
	moundAt,
	moundEmergent,
	moundKept,
	type Rgb,
	type SurfaceTones,
	surfaceRaster,
	surfaceTonesAt,
	treeClimate,
	treeSnow,
} from './surface';
import { FIELDS, fieldTonesAt } from './worked-ground';

const CELL_M = 2_000;
const TILE_M = CELL_M * SURFACE_TILE_CELLS;
const SLOPE = 0.05;
const GRAIN_M = 4_000;
/** Fine enough that the canopy's grain is drawn in full. */
const PIXEL_M = GRAIN_M / 8;
const DEEP_AT_M = 3_000;
const COAST_WIDTH_M = 6_000;
const LIT_SHARE = 0.25;
/** How far a bank's line reaches on a marsh's water, in a look that asks for a finer one there. */
const MARSH_SHARE = 0.4;
const LIGHT_LENGTH = Math.sqrt(1 + 0.09 + 1.21);
const WET_OPACITY = 0.8;
/** Warmth at which the ground is all cold, mild again, still mild, and all hot. */
const COLD_AT = 0.1;
const COOL_AT = 0.3;
const WARM_AT = 0.7;
const HOT_AT = 0.9;
const SNOW_BELOW = 0.2;
const SNOW_BAND = 0.1;
/** The slope, as it is lit, at which steep ground has shed all the snow it sheds. */
const SNOW_STEEPEST = 2;
const ROCK_STEEPEST = 2;
const ICE_BELOW = 0.15;
const TINT_FULL_M = 2_000;
const look: TerrainLook = {
	liftPerM: 12,
	light: { x: -1 / LIGHT_LENGTH, y: 0.3 / LIGHT_LENGTH, z: 1.1 / LIGHT_LENGTH },
	exaggeration: 12,
	hardness: 0,
	shadow: { color: 'relief-shadow', opacity: 0.5 },
	highlight: { color: 'relief-light', opacity: 0.5 },
	wet: { color: 'land-wet', opacity: WET_OPACITY },
	ground: {
		cold: { dry: 'land-cold', wet: 'land-cold-wet' },
		hot: { dry: 'land-hot', wet: 'land-hot-wet' },
		coldAt: COLD_AT,
		coolAt: COOL_AT,
		warmAt: WARM_AT,
		hotAt: HOT_AT,
	},
	snow: {
		color: 'snow',
		opacity: 0,
		below: SNOW_BELOW,
		band: SNOW_BAND,
		steepest: SNOW_STEEPEST,
		shed: 0,
		onTrees: 0,
	},
	ice: { color: 'sea-ice', opacity: 0, below: ICE_BELOW },
	tint: {
		color: 'relief-tint',
		cold: 'relief-tint-cold',
		hot: 'relief-tint-hot',
		opacity: 0.1,
		fullM: TINT_FULL_M,
		steepest: ROCK_STEEPEST,
		onSteep: 0,
	},
	canopy: {
		color: 'cover-canopy',
		dry: 'cover-canopy-dry',
		cold: 'cover-canopy-cold',
		hot: 'cover-canopy-hot',
		opacity: 0.5,
		grainM: GRAIN_M,
		relief: 0.8,
	},
	flat: {
		color: 'relief-low',
		dry: 'relief-low-dry',
		cold: 'relief-low-cold',
		hot: 'relief-low-hot',
		opacity: 0.4,
	},
	fields: {
		leaf: 'field-leaf',
		grain: 'field-grain',
		plowed: 'field-plowed',
		hedge: 'field-hedge',
		opacity: 0.8,
		coldCast: 0.5,
		hotCast: 0.25,
		districtM: CELL_M * 21,
		longM: CELL_M * 5.8,
		shortM: CELL_M * 3,
		hedgeM: CELL_M * 0.3,
	},
	dunes: {
		color: 'sand',
		cold: 'sand-cold',
		hot: 'sand-hot',
		opacity: 0.7,
		lengthM: CELL_M * 4.5,
		relief: 0.2,
		wind: { x: 0.8, y: 0.6 },
	},
	edge: { color: 'relief-edge', opacity: 0.6, widthM: 1_200 },
	water: {
		shallow: 'water-shallow',
		cold: 'water-shallow-cold',
		hot: 'water-shallow-hot',
		deep: 'water-deep',
		deepAtM: DEEP_AT_M,
		bands: 0,
		wander: 0,
		wanderM: TILE_M,
	},
	coast: { color: 'coast', opacity: 0.8, widthM: COAST_WIDTH_M, litShare: LIT_SHARE },
	grain: { strength: 0, sizeM: TILE_M },
	realm: {
		band: 0,
		bandM: CELL_M,
		strip: 0,
		stripM: CELL_M,
		line: { color: 'border', opacity: 0, widthM: CELL_M },
		colors: [],
	},
};
const PAPER: Rgb = [250, 250, 250];
const SHALLOW: Rgb = [200, 210, 220];
const SHALLOW_COLD: Rgb = [160, 170, 200];
const SHALLOW_HOT: Rgb = [130, 220, 200];
const DEEP: Rgb = [120, 130, 140];
const WET: Rgb = [90, 150, 90];
const COLD_DRY: Rgb = [180, 180, 190];
const COLD_WET: Rgb = [110, 130, 140];
const HOT_DRY: Rgb = [240, 210, 150];
const HOT_WET: Rgb = [60, 160, 60];
const SNOW: Rgb = [255, 255, 255];
const CANOPY_WET: Rgb = [100, 110, 100];
const CANOPY_DRY: Rgb = [160, 150, 90];
const LOW_WET: Rgb = [150, 160, 170];
const LOW_DRY: Rgb = [200, 180, 140];
const CANOPY_COLD: Rgb = [60, 90, 100];
const FIELD_LEAF: Rgb = [76, 154, 60];
const FIELD_GRAIN: Rgb = [230, 192, 64];
const FIELD_PLOWED: Rgb = [138, 80, 48];
const FIELD_HEDGE: Rgb = [32, 48, 24];
const SAND: Rgb = [240, 200, 120];
const SAND_COLD: Rgb = [170, 170, 170];
const SAND_HOT: Rgb = [230, 140, 80];
const ROCK: Rgb = [128, 128, 128];
const ROCK_COLD: Rgb = [100, 110, 150];
const ROCK_HOT: Rgb = [190, 130, 80];
const CANOPY_HOT: Rgb = [40, 140, 50];
const LOW_COLD: Rgb = [170, 180, 200];
const LOW_HOT: Rgb = [90, 170, 110];
const ICE_COLOR: Rgb = [240, 245, 250];
const palette = {
	paper: PAPER,
	'land-wet': WET,
	'land-cold': COLD_DRY,
	'land-cold-wet': COLD_WET,
	'land-hot': HOT_DRY,
	'land-hot-wet': HOT_WET,
	snow: SNOW,
	'water-shallow': SHALLOW,
	'water-shallow-cold': SHALLOW_COLD,
	'water-shallow-hot': SHALLOW_HOT,
	'water-deep': DEEP,
	coast: [10, 10, 10],
	'relief-shadow': [0, 0, 0],
	'relief-light': [255, 255, 255],
	'relief-tint': ROCK,
	'relief-tint-cold': ROCK_COLD,
	'relief-tint-hot': ROCK_HOT,
	'cover-canopy': CANOPY_WET,
	'cover-canopy-dry': CANOPY_DRY,
	'cover-canopy-cold': CANOPY_COLD,
	'cover-canopy-hot': CANOPY_HOT,
	'field-leaf': FIELD_LEAF,
	'field-grain': FIELD_GRAIN,
	'field-plowed': FIELD_PLOWED,
	'field-hedge': FIELD_HEDGE,
	sand: SAND,
	'sand-cold': SAND_COLD,
	'sand-hot': SAND_HOT,
	'relief-low': LOW_WET,
	'relief-low-dry': LOW_DRY,
	'relief-low-cold': LOW_COLD,
	'relief-low-hot': LOW_HOT,
	'sea-ice': ICE_COLOR,
	'relief-edge': [20, 20, 20],
} as unknown as Record<ColorRole, Rgb>;

/** A tile from a height function and how far each point lies from the shore, in cells. */
function tile(
	height: (x: number, y: number) => number,
	inland: number | ((x: number, y: number) => number) = 1,
	cover: { canopy?: number; flat?: number } = {},
): SurfaceTile {
	const heights = new Float32Array(SURFACE_SAMPLES * SURFACE_SAMPLES);
	const shore = new Float32Array(heights.length);
	for (let b = 0; b < SURFACE_SAMPLES; b++) {
		for (let a = 0; a < SURFACE_SAMPLES; a++) {
			const x = (a - SURFACE_MARGIN + 0.5) * CELL_M;
			const y = (b - SURFACE_MARGIN + 0.5) * CELL_M;
			heights[b * SURFACE_SAMPLES + a] = height(x, y);
			shore[b * SURFACE_SAMPLES + a] = typeof inland === 'number' ? inland : inland(x, y);
		}
	}
	return {
		ti: 0,
		tj: 0,
		cellM: CELL_M,
		heights,
		inland: shore,
		...(cover.canopy ? { canopy: new Float32Array(heights.length).fill(cover.canopy) } : {}),
		...(cover.flat ? { flat: new Float32Array(heights.length).fill(cover.flat) } : {}),
		maxHeightM: Math.max(...heights),
	};
}

const CENTER = TILE_M / 2;
/** Cells from the shore: beyond the shore's rim. */
const FAR_INLAND = 4;

describe('surfaceTonesAt', () => {
	it('leaves flat ground untoned', () => {
		const flat = groundSource([tile(() => 0)]);
		const tones = surfaceTonesAt(flat, look, CENTER, CENTER, PIXEL_M);
		expect(tones.shadow).toBe(0);
		expect(tones.highlight).toBe(0);
		expect(tones.tint).toBe(0);
		expect(tones.land).toBe(1);
	});

	it('shades slopes facing away from the light and lights those facing it', () => {
		const facingEast = groundSource([tile((x) => (TILE_M - x) * SLOPE)]);
		const facingWest = groundSource([tile((x) => x * SLOPE)]);
		const east = surfaceTonesAt(facingEast, look, CENTER, CENTER, PIXEL_M);
		const west = surfaceTonesAt(facingWest, look, CENTER, CENTER, PIXEL_M);
		expect(east.shadow).toBeGreaterThan(0.3);
		expect(east.highlight).toBe(0);
		expect(west.highlight).toBeGreaterThan(0.3);
		expect(west.shadow).toBe(0);
	});

	it('is all water offshore, with no tone of the land', () => {
		const sea = groundSource([tile(() => 0, -10)]);
		const tones = surfaceTonesAt(sea, look, CENTER, CENTER, PIXEL_M);
		expect(tones.land).toBe(0);
		expect(tones.shadow + tones.highlight + tones.edge + tones.canopy).toBe(0);
	});
});

describe('biome tone', () => {
	/** Rain falling off to the east: soaked from the tile's middle westward, parched a tile east of it. */
	const rain: ClimateField = {
		cellM: TILE_M,
		originI: 0,
		originJ: -1,
		width: 2,
		height: 2,
		wetness: Float32Array.from([1, 0, 1, 0]),
		warmth: new Float32Array(4).fill(TEMPERATE),
		coolingPerM: 0,
		key: 'drier eastward',
	};
	const wetAt = (height: number, x: number) =>
		surfaceTonesAt(groundSource([tile(() => height)], undefined, rain), look, x, CENTER, PIXEL_M)
			.wet;

	it('tones land by how wet it is, read between the cells of the rain', () => {
		expect(wetAt(0, CENTER)).toBe(1);
		expect(wetAt(0, TILE_M * 0.75)).toBeCloseTo(0.75);
		expect(wetAt(0, TILE_M * 0.9)).toBeCloseTo(0.6);
	});

	it('thins the tone as the ground climbs, to nothing where the height is toned in full', () => {
		expect(wetAt(TINT_FULL_M / 2, CENTER)).toBeCloseTo(0.5);
		expect(wetAt(TINT_FULL_M, CENTER)).toBe(0);
		expect(wetAt(TINT_FULL_M * 2, CENTER)).toBe(0);
	});

	it('leaves land untoned where nothing says how wet it is', () => {
		expect(surfaceTonesAt(groundSource([tile(() => 0)]), look, CENTER, CENTER, PIXEL_M).wet).toBe(
			0,
		);
	});

	it('reads the rain at the grid’s edge beyond it', () => {
		const source = groundSource([], undefined, rain);
		expect(source.wetnessAt(-TILE_M * 50, 0)).toBe(1);
		expect(source.wetnessAt(TILE_M * 50, 0)).toBe(0);
	});

	it('paints wet land toward the wet color, by the tone’s opacity', () => {
		const soaked: ClimateField = { ...rain, wetness: new Float32Array(4).fill(1), key: 'soaked' };
		const SIZE = 8;
		const bounds = { minX: 0, minY: 0, maxX: TILE_M, maxY: TILE_M };
		const pixels = surfaceRaster(
			groundSource([tile(() => 0, FAR_INLAND)], undefined, soaked),
			look,
			palette,
			bounds,
			SIZE,
			SIZE,
		);
		const mixed = PAPER.map((channel, k) =>
			Math.round(channel + ((WET[k] ?? 0) - channel) * WET_OPACITY),
		);
		expect([...pixels.subarray(0, 3)]).toEqual(mixed);
	});
});

describe('water', () => {
	/** Land west of a straight shore down the middle of the tile, water east of it. */
	const landWest = groundSource([
		tile(
			() => 0,
			(x) => (CENTER - x) / CELL_M,
		),
	]);
	const landEast = groundSource([
		tile(
			() => 0,
			(x) => (x - CENTER) / CELL_M,
		),
	]);
	const at = (source: typeof landWest, x: number, pixelM = PIXEL_M) =>
		surfaceTonesAt(source, look, x, CENTER, pixelM);

	it('draws the shore where the distance crosses zero, softened over one pixel', () => {
		expect(at(landWest, CENTER - PIXEL_M).land).toBe(1);
		expect(at(landWest, CENTER).land).toBeCloseTo(0.5);
		expect(at(landWest, CENTER + PIXEL_M).land).toBe(0);
		const coarse = PIXEL_M * 8;
		expect(at(landWest, CENTER + coarse / 4, coarse).land).toBeCloseTo(0.25);
	});

	it('shows water as deep as the sea floor under it, and no deeper than full depth', () => {
		/** A sea floor falling away to the east: one cell per tile width, 1 km deeper each. */
		const SEA_CELLS = 8;
		const floor: SeaField = {
			cellM: TILE_M,
			originI: 0,
			originJ: 0,
			width: SEA_CELLS,
			height: 2,
			depths: Float32Array.from({ length: SEA_CELLS * 2 }, (_, k) => (k % SEA_CELLS) * 1_000),
			key: 'falling east',
		};
		const sea = groundSource([], floor);
		const depthAt = (x: number) => surfaceTonesAt(sea, look, x, TILE_M, PIXEL_M).depth;
		expect(sea.depthAt(TILE_M * 2, TILE_M)).toBeCloseTo(1_500);
		expect(depthAt(TILE_M / 2)).toBe(0);
		expect(depthAt(TILE_M * 2)).toBeCloseTo(0.5);
		expect(depthAt(TILE_M * 3.5)).toBe(1);
		// Beyond the floor's grid the sea is as deep as at its edge.
		expect(sea.depthAt(TILE_M * 100, TILE_M)).toBe((SEA_CELLS - 1) * 1_000);
		expect(sea.depthAt(-TILE_M * 100, TILE_M)).toBe(0);
		// With no floor to read, the sea is as deep as can be shown.
		expect(surfaceTonesAt(groundSource([]), look, CENTER, CENTER, PIXEL_M).depth).toBe(1);
	});

	it("lays the land's shadow on water the land stands between and the light", () => {
		// The light comes from the west: water east of land lies in its shadow.
		const shaded = at(landWest, CENTER + CELL_M / 4).coast;
		const lit = at(landEast, CENTER - CELL_M / 4).coast;
		expect(shaded).toBeGreaterThan(0.9);
		expect(lit).toBeGreaterThan(0);
		expect(lit).toBeLessThan(LIT_SHARE);
		expect(shaded).toBeGreaterThan(lit * 3);
	});

	it('fades the shadow out, sooner where the shore faces the light', () => {
		const reach = COAST_WIDTH_M * LIT_SHARE;
		expect(at(landEast, CENTER - reach * 1.5).coast).toBe(0);
		expect(at(landWest, CENTER + reach * 1.5).coast).toBeGreaterThan(0);
		expect(at(landWest, CENTER + COAST_WIDTH_M).coast).toBe(0);
	});
});

describe('cover', () => {
	const forest = groundSource([tile(() => 0, 1, { canopy: 1 })]);
	const sample = (source: typeof forest, pixelM: number) => {
		const tones = [];
		for (let k = 0; k < 400; k++) {
			const x = CENTER + (k % 20) * (GRAIN_M / 7);
			const y = CENTER + Math.floor(k / 20) * (GRAIN_M / 7);
			tones.push(surfaceTonesAt(source, look, x, y, pixelM));
		}
		return tones;
	};

	it('gives forest a grain: toned everywhere, and lit and shaded mound by mound', () => {
		const tones = sample(forest, PIXEL_M);
		expect(Math.min(...tones.map((t) => t.canopy))).toBeGreaterThan(0.5);
		expect(Math.max(...tones.map((t) => t.canopy))).toBeGreaterThan(0.9);
		expect(tones.some((t) => t.shadow > 0.2)).toBe(true);
		expect(tones.some((t) => t.highlight > 0.2)).toBe(true);
	});

	it('settles to an even tone when a mound is smaller than a pixel', () => {
		const tones = sample(forest, GRAIN_M * 2);
		const amounts = tones.map((t) => t.canopy);
		expect(Math.max(...amounts) - Math.min(...amounts)).toBeLessThan(1e-9);
		expect(tones.every((t) => t.shadow === 0 && t.highlight === 0)).toBe(true);
	});

	it('has leaves up close and is as even as smooth trees from afar', () => {
		const foliage = { ragged: 0.2, clumps: 0.4, toneSpread: 0.1, lit: 0.5 };
		const leafy: TerrainLook = { ...look, canopy: { ...look.canopy, foliage } };
		const leavesAt = (k: number, pixelM: number) =>
			[look, leafy].map((each) =>
				surfaceTonesAt(forest, each, CENTER + k * (GRAIN_M / 7), CENTER, pixelM),
			);
		let changed = 0;
		for (let k = 0; k < 100; k++) {
			const [smooth, leaves] = leavesAt(k, PIXEL_M);
			if (Math.abs((smooth?.shadow ?? 0) - (leaves?.shadow ?? 0)) > 0.05) changed += 1;
			const [smoothFar, leavesFar] = leavesAt(k, GRAIN_M * 2);
			expect(leavesFar).toEqual(smoothFar);
		}
		expect(changed).toBeGreaterThan(30);
	});

	it('finds the same mound from anywhere on it', () => {
		const mound = moundAt(10.3, -4.7);
		const again = moundAt(mound.x + 0.02, mound.y - 0.02);
		expect([again.i, again.j]).toEqual([mound.i, mound.j]);
		expect(again.inside).toBeGreaterThan(0.9);
	});

	it('keeps fewer mounds where trees are sparse', () => {
		let dense = 0;
		let sparse = 0;
		for (let i = 0; i < 2_000; i++) {
			const mound = moundAt(i * 1.37, i * 0.61);
			if (moundKept(mound, 1)) dense++;
			if (moundKept(mound, 0.3)) sparse++;
		}
		expect(dense).toBe(2_000);
		expect(sparse).toBeGreaterThan(450);
		expect(sparse).toBeLessThan(750);
	});

	it('tones flat cover plainly', () => {
		const lowland = groundSource([tile(() => 0, 1, { flat: 0.6 })]);
		const tones = surfaceTonesAt(lowland, look, CENTER, CENTER, PIXEL_M);
		expect(tones.flat).toBeCloseTo(0.6);
		expect(tones.canopy).toBe(0);
	});
});

describe('worn slopes', () => {
	const GULLY_M = CELL_M * 5;
	const FINE_M = GULLY_M / 40;
	const worn: TerrainLook = {
		...look,
		weathering: { gullies: 0.5, gullyM: GULLY_M, bumps: 0, bumpM: CELL_M * 3 },
	};

	it('have gullies that run the way the ground falls', () => {
		// An even mountainside that falls to the east, steep enough for gullies in full.
		const side = groundSource([tile((x) => ((TILE_M - x) * 1.2) / look.exaggeration)]);
		const shadeAt = (x: number, y: number) => surfaceTonesAt(side, worn, x, y, FINE_M).shadow;
		const stepM = GULLY_M / 8;
		let along = 0;
		let across = 0;
		for (let k = 0; k < 200; k++) {
			const x = CENTER + (k % 20) * GULLY_M * 0.27;
			const y = CENTER + Math.floor(k / 20) * GULLY_M * 0.43;
			along += Math.abs(shadeAt(x + stepM, y) - shadeAt(x, y));
			across += Math.abs(shadeAt(x, y + stepM) - shadeAt(x, y));
		}
		expect(across).toBeGreaterThan(along * 2);
	});

	it('leave level ground as it was', () => {
		const flat = groundSource([tile(() => 400)]);
		const bumpy = {
			...worn,
			weathering: { gullies: 0.5, gullyM: GULLY_M, bumps: 0.5, bumpM: GULLY_M },
		};
		for (let k = 0; k < 20; k++) {
			const [x, y] = [CENTER + k * 1_310, CENTER + k * 770];
			const plain = surfaceTonesAt(flat, look, x, y, FINE_M);
			expect(surfaceTonesAt(flat, bumpy, x, y, FINE_M)).toEqual(plain);
		}
	});

	it('lose the gullies that are too narrow for the pixels', () => {
		for (const weight of gullyWeights(GULLY_M, FINE_M)) expect(weight).toBeGreaterThan(0);
		for (const weight of gullyWeights(GULLY_M, GULLY_M)) expect(weight).toBe(0);
	});
});

describe('watercourses', () => {
	/** Cells from the tile's north-west corner. */
	const MID = SURFACE_TILE_CELLS / 2;

	/** Stretches listed for every square of the tile, as the engine lists them: a river's, or a marsh's own water. */
	function listed(stretches: readonly number[][], marsh = false): TileRivers {
		const near = new Int16Array(RIVERS.buckets * RIVERS.buckets * RIVERS.slots).fill(RIVERS.none);
		for (let square = 0; square < RIVERS.buckets * RIVERS.buckets; square++) {
			stretches.forEach((_, index) => {
				near[square * RIVERS.slots + index] = index;
			});
		}
		return {
			stretches: Float32Array.from(stretches.flatMap((stretch) => [...stretch, marsh ? 1 : 0])),
			near,
		};
	}

	/** A course running north to south down the middle of the tile, this many cells wide. */
	const river = (
		widthCells: number,
		inland: number | ((x: number, y: number) => number) = FAR_INLAND,
		marsh = false,
	) =>
		groundSource([
			{
				...tile(() => 0, inland),
				rivers: listed(
					[
						[MID, -4, MID, MID, widthCells / 2, widthCells / 2],
						[MID, MID, MID, SURFACE_TILE_CELLS + 4, widthCells / 2, widthCells / 2],
					],
					marsh,
				),
			},
		]);
	/** Tones this many cells east of the course's axis, halfway down the tile. */
	const across = (source: ReturnType<typeof river>, cells: number, pixelM = PIXEL_M, y = CENTER) =>
		surfaceTonesAt(source, look, (MID + cells) * CELL_M, y, pixelM);

	it('is water between its banks and land beyond them, a pixel of blend at each bank', () => {
		const wide = river(4);
		expect(across(wide, 0).land).toBe(0);
		expect(across(wide, 1.5).land).toBe(0);
		expect(across(wide, -1.5).land).toBe(0);
		expect(across(wide, 2).land).toBeCloseTo(0.5);
		expect(across(wide, 3).land).toBe(1);
		expect(across(wide, -3).land).toBe(1);
	});

	it('fades a stream thinner than a pixel by the share of the pixel it covers', () => {
		const thread = river(0.1);
		const pixelM = CELL_M;
		expect(across(thread, 0, pixelM).land).toBeCloseTo(0.9);
		expect(across(thread, 0.3, pixelM).land).toBeCloseTo(0.9);
		expect(across(thread, 2, pixelM).land).toBe(1);
	});

	it('lays each bank’s line: a clear middle in a wide river, all line in a narrow stream', () => {
		const lineCells = COAST_WIDTH_M / CELL_M;
		const wide = river(lineCells * 4);
		expect(across(wide, 0).coast).toBe(0);
		expect(across(wide, -lineCells * 1.9).coast).toBeGreaterThan(0.5);
		const narrow = river(lineCells / 2);
		for (const cells of [-0.2, 0, 0.2] as const) {
			expect(across(narrow, cells * lineCells).coast).toBeGreaterThan(0.5);
		}
	});

	it('lays a finer line on the water a marsh holds, where the look asks for one, and on no river', () => {
		const lineCells = COAST_WIDTH_M / CELL_M;
		const finer: TerrainLook = { ...look, coast: { ...look.coast, marshShare: MARSH_SHARE } };
		const tones = (source: ReturnType<typeof river>, cells: number, terrain: TerrainLook) =>
			surfaceTonesAt(source, terrain, (MID + cells) * CELL_M, CENTER, PIXEL_M);
		const pond = river(lineCells * 4, FAR_INLAND, true);
		const stream = river(lineCells * 4);
		// Under the shaded west bank: half the line's reach in from it, past where the finer line ends.
		const inFromBank = -lineCells * 1.5;
		expect(tones(stream, inFromBank, finer).coast).toBeGreaterThan(0);
		expect(tones(pond, inFromBank, finer).coast).toBe(0);
		expect(tones(pond, -lineCells * 1.95, finer).coast).toBeGreaterThan(0);
		// A look that asks for nothing draws a marsh's water as it draws a river.
		expect(tones(pond, inFromBank, look)).toEqual(tones(stream, inFromBank, look));
		expect(tones(stream, inFromBank, finer)).toEqual(tones(stream, inFromBank, look));
	});

	it('darkens the bank that stands between the water and the light more than the lit one', () => {
		const lineCells = COAST_WIDTH_M / CELL_M;
		const wide = river(lineCells * 4);
		// The light comes from the west: the west bank shades its water, the east bank is lit.
		const underWestBank = across(wide, -lineCells * 1.95).coast;
		const underEastBank = across(wide, lineCells * 1.95).coast;
		expect(underWestBank).toBeGreaterThan(underEastBank);
		expect(underEastBank).toBeGreaterThan(0);
	});

	it('tells the nearer bank even from the middle of the water', () => {
		const rivers = listed([[MID, 0, MID, SURFACE_TILE_CELLS, 2, 2]]);
		const east = nearestStretch(rivers, MID + 0.5, MID);
		const west = nearestStretch(rivers, MID - 0.5, MID);
		const middle = nearestStretch(rivers, MID, MID);
		expect(east?.awayX).toBe(1);
		expect(west?.awayX).toBe(-1);
		expect(east?.awayY).toBeCloseTo(0);
		expect(Math.abs(middle?.awayX ?? 0)).toBe(1);
		expect(middle?.axis).toBe(0);
	});

	it('has no river where a square of the tile lists none', () => {
		const rivers = listed([[MID, 0, MID, SURFACE_TILE_CELLS, 2, 2]]);
		rivers.near.fill(RIVERS.none);
		expect(nearestStretch(rivers, MID, MID)).toBeUndefined();
		const dry = groundSource([{ ...tile(() => 0, FAR_INLAND), rivers }]);
		expect(surfaceTonesAt(dry, look, CENTER, CENTER, PIXEL_M).land).toBe(1);
	});

	describe('where a river runs into the sea', () => {
		/** Land north of a shore across the middle of the tile, sea south of it. */
		const shore = (_x: number, y: number) => (CENTER - y) / CELL_M;
		/** Wider than the bank lines reach, so only a shore's line could cross its middle. */
		const WIDTH = (COAST_WIDTH_M / CELL_M) * 3;
		const mouth = river(WIDTH, shore);
		const coast = groundSource([tile(() => 0, shore)]);
		const atShore = (source: ReturnType<typeof river>, cells: number, inlandCells: number) =>
			surfaceTonesAt(source, look, (MID + cells) * CELL_M, CENTER - inlandCells * CELL_M, PIXEL_M);

		it('opens like a funnel: the corner between bank and shore is water', () => {
			// Just outside the river's bank and just inland of the shore: land, taken one by one.
			const corner = [WIDTH / 2 + 0.25, 0.25] as const;
			expect(atShore(coast, ...corner).land).toBe(1);
			expect(atShore(mouth, ...corner).land).toBe(0);
			// Away from the mouth the shore lies where it did, and upstream so do the banks.
			expect(atShore(mouth, WIDTH * 2, 0.25).land).toBe(1);
			expect(atShore(mouth, WIDTH / 2 + 0.25, 6).land).toBe(1);
		});

		it('lays no line across the mouth: the two waters are one', () => {
			// On the shoreline itself, a coast lays its line at full strength...
			expect(atShore(coast, 0, -0.2).coast).toBeGreaterThan(0.3);
			// ...but not across the middle of a river running out through it.
			expect(atShore(mouth, 0, -0.2).coast).toBe(0);
			expect(atShore(mouth, 0, 0.2).coast).toBe(0);
		});
	});
});

describe('edges', () => {
	/** A ridge running east to west, too steep on its far side to see: it folds out of sight. */
	const RIDGE_Y = TILE_M / 2;
	const ridge = groundSource([tile((_x, y) => Math.max(0, 3_000 - Math.abs(y - RIDGE_Y) * 0.25))]);

	it('darkens the ground just under a silhouette, and nothing else', () => {
		// Sampled at cell centers, the ridge's top is flat for a cell; its far lip is the silhouette.
		const lip = RIDGE_Y - CELL_M / 2;
		const underCrest = surfaceTonesAt(ridge, look, CENTER, lip + 100, PIXEL_M);
		const nearSlope = surfaceTonesAt(ridge, look, CENTER, RIDGE_Y + CELL_M * 4, PIXEL_M);
		const plain = surfaceTonesAt(ridge, look, CENTER, TILE_M * 0.9, PIXEL_M);
		expect(underCrest.edge).toBeGreaterThan(0.8);
		expect(nearSlope.edge).toBe(0);
		expect(plain.edge).toBe(0);
	});

	it('draws no edge without a tilt: in plan view nothing hides anything', () => {
		const flatOn = { ...look, liftPerM: 0 };
		expect(surfaceTonesAt(ridge, flatOn, CENTER, RIDGE_Y - CELL_M / 2 + 100, PIXEL_M).edge).toBe(0);
	});
});

describe('surfaceRaster', () => {
	const SIZE = 8;
	const bounds = { minX: 0, minY: 0, maxX: TILE_M, maxY: TILE_M };

	it('paints flat land in the paper color and open water in the deep one', () => {
		const land = surfaceRaster(
			groundSource([tile(() => 0, FAR_INLAND)]),
			look,
			palette,
			bounds,
			SIZE,
			SIZE,
		);
		expect([...land.subarray(0, 4)]).toEqual([...PAPER, 255]);
		const sea = surfaceRaster(groundSource([]), look, palette, bounds, SIZE, SIZE);
		expect([...sea.subarray(0, 4)]).toEqual([...DEEP, 255]);
	});

	it('paints water by its depth, between the shallow color and the deep one', () => {
		const floor: SeaField = {
			cellM: TILE_M,
			originI: 0,
			originJ: 0,
			width: 2,
			height: 2,
			depths: new Float32Array(4).fill(DEEP_AT_M / 2),
			key: 'half deep',
		};
		const offshoreCells = (COAST_WIDTH_M * 1.5) / CELL_M;
		const water = groundSource([tile(() => 0, -offshoreCells)], floor);
		const [r = 0] = surfaceRaster(water, look, palette, bounds, SIZE, SIZE);
		expect(r).toBe(Math.round((SHALLOW[0] + DEEP[0]) / 2));
	});

	it('darkens a slope turned from the light', () => {
		const slope = groundSource([tile((x) => (TILE_M - x) * SLOPE)]);
		const pixels = surfaceRaster(slope, look, palette, bounds, SIZE, SIZE);
		const middle = (SIZE / 2) * SIZE + SIZE / 2;
		expect(pixels[middle * 4] ?? 0).toBeLessThan(PAPER[0] - 20);
	});

	it('draws some of a picture’s rows alone: drawn a few rows at a time, it is the picture drawn at once', () => {
		const WIDTH = 24;
		const HEIGHT = 18;
		const BAND = 5;
		// Sloping ground under trees beside water: every tone there is, across the picture.
		const ground = groundSource([
			tile(
				(x, y) => (TILE_M - x) * SLOPE + y * SLOPE * 0.3,
				(x) => (x - TILE_M / 2) / CELL_M,
				{
					canopy: 1,
				},
			),
		]);
		const whole = surfaceRaster(ground, look, palette, bounds, WIDTH, HEIGHT);
		expect(new Set(whole).size).toBeGreaterThan(8);
		const banded = new Uint8Array(whole.length);
		for (let from = 0; from < HEIGHT; from += BAND) {
			const rows = { from, to: Math.min(HEIGHT, from + BAND) };
			const band = surfaceRaster(ground, look, palette, bounds, WIDTH, HEIGHT, rows);
			expect(band.length).toBe((rows.to - rows.from) * WIDTH * 4);
			banded.set(band, from * WIDTH * 4);
		}
		expect(banded).toEqual(whole);
	});
});

describe('water in bands', () => {
	const BANDS = 3;
	/** A sea floor falling away to the east, a band deeper with every tile's width. */
	const SEA_CELLS = 8;
	const floor: SeaField = {
		cellM: TILE_M,
		originI: 0,
		originJ: 0,
		width: SEA_CELLS,
		height: 2,
		depths: Float32Array.from(
			{ length: SEA_CELLS * 2 },
			(_, k) => ((k % SEA_CELLS) * DEEP_AT_M) / BANDS,
		),
		key: 'a band a tile',
	};
	const sea = groundSource([], floor);
	const banded: TerrainLook = { ...look, water: { ...look.water, bands: BANDS } };
	const depthAt = (x: number, pixelM = PIXEL_M, terrain = banded, y = TILE_M) =>
		surfaceTonesAt(sea, terrain, x, y, pixelM).depth;
	/** Where the water passes from one band into the next: the first such edge. */
	const EDGE_X = TILE_M * 1.5;

	it('shows each band as one level tone, a step deeper than the last', () => {
		for (const [tiles, level] of [
			[0.6, 0],
			[1, 0],
			[1.4, 0],
			[1.6, 1],
			[2, 1],
			[3, 2],
			[4, 3],
			[6, 3],
		] as const) {
			expect(depthAt(TILE_M * tiles)).toBeCloseTo(level / BANDS, 12);
		}
	});

	it('never shows deeper water as shallower', () => {
		let last = 0;
		for (let x = 0; x < TILE_M * SEA_CELLS; x += TILE_M / 37) {
			const depth = depthAt(x);
			expect(depth).toBeGreaterThanOrEqual(last);
			last = depth;
		}
		expect(last).toBe(1);
	});

	it('draws the step between bands over one pixel, however large a pixel is', () => {
		for (const pixelM of [PIXEL_M, PIXEL_M * 16]) {
			expect(depthAt(EDGE_X - pixelM * 1.01, pixelM)).toBe(0);
			const within = depthAt(EDGE_X - pixelM / 2, pixelM);
			expect(within).toBeGreaterThan(0);
			expect(within).toBeLessThan(1 / BANDS);
			expect(depthAt(EDGE_X + pixelM * 0.01, pixelM)).toBeCloseTo(1 / BANDS, 12);
		}
	});

	it('lets the edges wander: along one depth, the water falls in the band either side', () => {
		const wandering: TerrainLook = {
			...look,
			water: { ...look.water, bands: BANDS, wander: 0.3, wanderM: TILE_M / 4 },
		};
		const levels = new Set<number>();
		for (let k = 0; k < 400; k++) {
			const depth = depthAt(EDGE_X, PIXEL_M, wandering, TILE_M * (0.6 + k * 0.002));
			if (depth === 0 || Math.abs(depth - 1 / BANDS) < 1e-12) levels.add(depth);
		}
		expect(levels.size).toBe(2);
		// Well inside a band nothing wanders that far.
		expect(depthAt(TILE_M * 3, PIXEL_M, wandering)).toBeCloseTo(2 / BANDS, 12);
	});

	it('is fully deep where there is no sea floor to read', () => {
		expect(surfaceTonesAt(groundSource([]), banded, CENTER, CENTER, PIXEL_M).depth).toBe(1);
	});
});

describe('the print’s grain', () => {
	const STRENGTH = 0.1;
	const grained: TerrainLook = { ...look, grain: { strength: STRENGTH, sizeM: GRAIN_M } };
	const land = groundSource([tile(() => 0, FAR_INLAND)]);
	const grainAt = (x: number, y: number, pixelM = PIXEL_M) =>
		surfaceTonesAt(land, grained, x, y, pixelM).grain;

	it('is nothing in a look without it', () => {
		expect(surfaceTonesAt(land, look, CENTER, CENTER, PIXEL_M).grain).toBe(0);
	});

	it('differs from speck to speck, lighter here and darker there, within its strength', () => {
		const values = Array.from({ length: 200 }, (_, k) =>
			grainAt(CENTER + k * GRAIN_M * 0.37, CENTER + k * GRAIN_M * 0.11),
		);
		expect(Math.max(...values)).toBeGreaterThan(STRENGTH / 4);
		expect(Math.min(...values)).toBeLessThan(-STRENGTH / 4);
		for (const value of values) expect(Math.abs(value)).toBeLessThanOrEqual(STRENGTH * 2);
	});

	it('lies on water as on land: the same speck whatever is under it', () => {
		const water = groundSource([tile(() => 0, -10)]);
		expect(surfaceTonesAt(water, grained, CENTER, CENTER, PIXEL_M).grain).toBe(
			grainAt(CENTER, CENTER),
		);
	});

	it('is gone where its coarsest specks are smaller than a pixel', () => {
		expect(grainAt(CENTER, CENTER, GRAIN_M)).toBe(0);
	});

	it('lightens and darkens what is painted, and leaves white no whiter', () => {
		const SIZE = 16;
		const bounds = { minX: 0, minY: 0, maxX: TILE_M / 8, maxY: TILE_M / 8 };
		const pixels = surfaceRaster(land, grained, palette, bounds, SIZE, SIZE);
		const reds = Array.from({ length: SIZE * SIZE }, (_, k) => pixels[k * 4] ?? 0);
		expect(Math.min(...reds)).toBeLessThan(PAPER[0]);
		expect(Math.max(...reds)).toBeGreaterThan(PAPER[0]);
		expect(Math.max(...reds)).toBeLessThanOrEqual(255);
		const pixelM = TILE_M / 8 / SIZE;
		const at = surfaceTonesAt(land, grained, pixelM / 2, pixelM / 2, pixelM);
		expect(pixels[0]).toBe(Math.round(Math.min(255, PAPER[0] * (1 + at.grain))));
	});
});

describe('hard shading', () => {
	const facingEast = (slope: number) => groundSource([tile((x) => (TILE_M - x) * slope)]);
	const shadeOf = (slope: number, hardness: number) =>
		surfaceTonesAt(facingEast(slope), { ...look, hardness }, CENTER, CENTER, PIXEL_M).shadow;

	it('deepens the half-shades, and leaves no shade and full shade as they are', () => {
		const soft = shadeOf(SLOPE / 4, 0);
		expect(soft).toBeGreaterThan(0.05);
		expect(soft).toBeLessThan(0.6);
		expect(shadeOf(SLOPE / 4, 1)).toBeCloseTo(soft + soft * (1 - soft), 12);
		expect(shadeOf(0, 1)).toBe(0);
		// A slope steep enough to be in full shade is no darker for it.
		const steep = SLOPE * 40;
		expect(shadeOf(steep, 0)).toBe(1);
		expect(shadeOf(steep, 1)).toBe(1);
	});

	it('keeps steeper slopes darker than gentler ones, however hard', () => {
		for (const hardness of [0, 0.5, 1]) {
			let last = 0;
			for (let slope = 0; slope <= SLOPE * 4; slope += SLOPE / 8) {
				const shade = shadeOf(slope, hardness);
				expect(shade).toBeGreaterThanOrEqual(last);
				expect(shade).toBeLessThanOrEqual(1);
				last = shade;
			}
		}
	});
});

describe('cover and low ground by the rain', () => {
	const SIZE = 8;
	const bounds = { minX: 0, minY: 0, maxX: TILE_M, maxY: TILE_M };
	/** No wet tone on the ground, so only what lies on it tells wet land from dry. */
	const treesOnly: TerrainLook = { ...look, wet: { ...look.wet, opacity: 0 } };
	const forestUnder = (wetness: number) => meanColor({ canopy: 1 }, wetness);
	const meanColor = (cover: { canopy?: number; flat?: number }, wetness: number) => {
		const rain: ClimateField = {
			cellM: TILE_M,
			originI: -1,
			originJ: -1,
			width: 3,
			height: 3,
			wetness: new Float32Array(9).fill(wetness),
			warmth: new Float32Array(9).fill(TEMPERATE),
			coolingPerM: 0,
			key: `rain ${wetness}`,
		};
		const forest = groundSource([tile(() => 0, FAR_INLAND, cover)], undefined, rain);
		const pixels = surfaceRaster(forest, treesOnly, palette, bounds, SIZE, SIZE);
		const mean = [0, 0, 0];
		for (let k = 0; k < SIZE * SIZE; k++) {
			for (let channel = 0; channel < mean.length; channel++) {
				mean[channel] = (mean[channel] ?? 0) + (pixels[k * 4 + channel] ?? 0) / (SIZE * SIZE);
			}
		}
		return mean;
	};

	it('colors forest by how wet the land is, from its dry color to its soaked one', () => {
		const [dryRed = 0, , dryBlue = 0] = forestUnder(0);
		const [wetRed = 0, , wetBlue = 0] = forestUnder(1);
		const [midRed = 0] = forestUnder(0.5);
		// The dry color is redder and less blue than the soaked one.
		expect(dryRed).toBeGreaterThan(wetRed + 10);
		expect(dryBlue).toBeLessThan(wetBlue);
		expect(midRed).toBeGreaterThan(wetRed);
		expect(midRed).toBeLessThan(dryRed);
	});

	it('colors low ground by how wet the land is: a dry basin and a fen do not read alike', () => {
		const opacity = treesOnly.flat.opacity;
		const expected = (tone: Rgb) =>
			tone.map((channel, k) => (PAPER[k] ?? 0) + (channel - (PAPER[k] ?? 0)) * opacity);
		const lowUnder = (wetness: number) => meanColor({ flat: 1 }, wetness);
		lowUnder(0).forEach((channel, k) => {
			expect(channel).toBeCloseTo(expected(LOW_DRY)[k] ?? 0, 0);
		});
		lowUnder(1).forEach((channel, k) => {
			expect(channel).toBeCloseTo(expected(LOW_WET)[k] ?? 0, 0);
		});
		const [midRed = 0] = lowUnder(0.5);
		expect(midRed).toBeCloseTo(((expected(LOW_DRY)[0] ?? 0) + (expected(LOW_WET)[0] ?? 0)) / 2, 0);
	});
});

describe('the ground by its climate', () => {
	const SIZE = 8;
	const bounds = { minX: 0, minY: 0, maxX: TILE_M, maxY: TILE_M };
	const COOLING_PER_M = 1e-4;
	/** One climate over the tile: this wet, and this warm by the sea. */
	const climate = (warmth: number, wetness = 0): ClimateField => ({
		cellM: TILE_M,
		originI: -1,
		originJ: -1,
		width: 3,
		height: 3,
		wetness: new Float32Array(9).fill(wetness),
		warmth: new Float32Array(9).fill(warmth),
		coolingPerM: COOLING_PER_M,
		key: `climate ${warmth} ${wetness}`,
	});
	const tonesIn = (warmth: number, heightM = 0, terrain = look) =>
		surfaceTonesAt(
			groundSource([tile(() => heightM)], undefined, climate(warmth)),
			terrain,
			CENTER,
			CENTER,
			PIXEL_M,
		);
	/** The color of level, bare land in a climate: every pixel of it is the same. */
	const landIn = (warmth: number, wetness: number, terrain = look) => {
		const land = groundSource([tile(() => 0, FAR_INLAND)], undefined, climate(warmth, wetness));
		return [...surfaceRaster(land, terrain, palette, bounds, SIZE, SIZE).subarray(0, 3)];
	};
	const wetOver = (dry: Rgb, wet: Rgb) =>
		dry.map((channel, k) => Math.round(channel + ((wet[k] ?? 0) - channel) * WET_OPACITY));
	const snowy: TerrainLook = { ...look, snow: { ...look.snow, opacity: 1 } };

	it('is a mild climate’s ground between cool and warm, and where nothing says how warm it is', () => {
		for (const warmth of [COOL_AT, (COOL_AT + WARM_AT) / 2, WARM_AT]) {
			expect(tonesIn(warmth)).toMatchObject({ cold: 0, hot: 0 });
			expect(landIn(warmth, 0)).toEqual([...PAPER]);
		}
		const unknown = surfaceTonesAt(groundSource([tile(() => 0)]), look, CENTER, CENTER, PIXEL_M);
		expect(unknown).toMatchObject({ cold: 0, hot: 0, snow: 0 });
	});

	it('is a cold climate’s ground in the cold and a hot one’s in the heat, dry and wet', () => {
		expect(landIn(COLD_AT, 0)).toEqual([...COLD_DRY]);
		expect(landIn(0, 0)).toEqual([...COLD_DRY]);
		expect(landIn(HOT_AT, 0)).toEqual([...HOT_DRY]);
		expect(landIn(1, 0)).toEqual([...HOT_DRY]);
		expect(landIn(COLD_AT, 1)).toEqual(wetOver(COLD_DRY, COLD_WET));
		expect(landIn(HOT_AT, 1)).toEqual(wetOver(HOT_DRY, HOT_WET));
	});

	it('eases from one climate’s ground to the next, never past either', () => {
		let lastCold = 1;
		let lastHot = 0;
		for (let warmth = 0; warmth <= 1; warmth += 0.02) {
			const { cold, hot } = tonesIn(warmth);
			expect(cold).toBeLessThanOrEqual(lastCold);
			expect(hot).toBeGreaterThanOrEqual(lastHot);
			expect(cold * hot).toBe(0);
			lastCold = cold;
			lastHot = hot;
		}
		expect(lastCold).toBe(0);
		expect(lastHot).toBe(1);
	});

	it('is colder the higher the ground stands', () => {
		const MILD = (COOL_AT + WARM_AT) / 2;
		const toColdM = (MILD - COLD_AT) / COOLING_PER_M;
		expect(tonesIn(MILD, 0).cold).toBe(0);
		const partWay = tonesIn(MILD, toColdM * 0.75).cold;
		expect(partWay).toBeGreaterThan(0);
		expect(partWay).toBeLessThan(1);
		expect(tonesIn(MILD, toColdM).cold).toBe(1);
	});

	it('lays snow where it is cold enough: in full a band below its line, none at the line', () => {
		expect(tonesIn(SNOW_BELOW).snow).toBe(0);
		expect(tonesIn(SNOW_BELOW - SNOW_BAND / 2).snow).toBeCloseTo(0.5, 6);
		expect(tonesIn(SNOW_BELOW - SNOW_BAND).snow).toBeCloseTo(1, 6);
		expect(tonesIn(0).snow).toBe(1);
		expect(tonesIn(1).snow).toBe(0);
	});

	it('caps high ground with snow in a climate too warm for it by the sea', () => {
		const MILD = (COOL_AT + WARM_AT) / 2;
		const snowLineM = (MILD - SNOW_BELOW) / COOLING_PER_M;
		expect(tonesIn(MILD, snowLineM * 0.9).snow).toBe(0);
		expect(tonesIn(MILD, snowLineM + SNOW_BAND / COOLING_PER_M).snow).toBe(1);
	});

	it('paints snow over the ground, wet or dry, and leaves a look without snow bare', () => {
		expect(landIn(0, 1, snowy)).toEqual([...SNOW]);
		expect(landIn(0, 0, snowy)).toEqual([...SNOW]);
		expect(landIn(0, 0)).toEqual([...COLD_DRY]);
	});

	it('keeps the trees dark on snow: snow lies under them', () => {
		const forest = groundSource(
			[tile(() => 0, FAR_INLAND, { canopy: 1 })],
			undefined,
			climate(0, 1),
		);
		const pixels = surfaceRaster(forest, snowy, palette, bounds, SIZE, SIZE);
		let red = 0;
		for (let k = 0; k < SIZE * SIZE; k++) red += (pixels[k * 4] ?? 0) / (SIZE * SIZE);
		expect(red).toBeLessThan(SNOW[0] - 30);
		expect(red).toBeGreaterThan(CANOPY_WET[0]);
	});

	describe('trees under snow', () => {
		/** How red a forest is, on average, where they hold this share of the snow, in a climate this warm. */
		const forestRed = (onTrees: number, warmth: number) => {
			const forest = groundSource(
				[tile(() => 0, FAR_INLAND, { canopy: 1 })],
				undefined,
				climate(warmth, 1),
			);
			const terrain: TerrainLook = { ...snowy, snow: { ...snowy.snow, onTrees } };
			const pixels = surfaceRaster(forest, terrain, palette, bounds, SIZE, SIZE);
			let red = 0;
			for (let k = 0; k < SIZE * SIZE; k++) red += (pixels[k * 4] ?? 0) / (SIZE * SIZE);
			return red;
		};
		const SOME = 0.5;
		/** How much lighter a dusted forest is than a bare one, in the red channel at least. */
		const DUSTED_BY = 10;

		it('are dusted with the share of the snow they hold, and white with all of it', () => {
			const bare = forestRed(0, 0);
			const dusted = forestRed(SOME, 0);
			expect(dusted).toBeGreaterThan(bare + DUSTED_BY);
			expect(forestRed(1, 0)).toBeGreaterThan(dusted);
		});

		it('hold none where no snow lies', () => {
			expect(forestRed(1, 1)).toBeCloseTo(forestRed(0, 1), 6);
		});
	});
});

describe('what the climate does to trees, low ground, snow and water', () => {
	const SIZE = 8;
	const bounds = { minX: 0, minY: 0, maxX: TILE_M, maxY: TILE_M };
	const climate = (warmth: number, wetness: number): ClimateField => ({
		cellM: TILE_M,
		originI: -1,
		originJ: -1,
		width: 3,
		height: 3,
		wetness: new Float32Array(9).fill(wetness),
		warmth: new Float32Array(9).fill(warmth),
		coolingPerM: 0,
		key: `climate ${warmth} ${wetness}`,
	});
	/** No tone on the ground itself, and cover at full strength: a pixel is its cover's color. */
	const coverOnly: TerrainLook = {
		...look,
		wet: { ...look.wet, opacity: 0 },
		flat: { ...look.flat, opacity: 1 },
	};
	const lowIn = (warmth: number, wetness: number) => {
		const low = groundSource(
			[tile(() => 0, FAR_INLAND, { flat: 1 })],
			undefined,
			climate(warmth, wetness),
		);
		return [...surfaceRaster(low, coverOnly, palette, bounds, SIZE, SIZE).subarray(0, 3)];
	};

	it('has snow on the lit side of leafy trees and needles in the lee', () => {
		// Crowns that catch no light, so that the snow itself is read and not the shade it lies in.
		const foliage = { ragged: 0, clumps: 0.01, toneSpread: 0, lit: 1 };
		const leafy: TerrainLook = {
			...look,
			snow: { ...look.snow, opacity: 0.9, onTrees: 0.5 },
			canopy: { ...look.canopy, relief: 0, foliage },
		};
		const forest = groundSource(
			[tile(() => 0, FAR_INLAND, { canopy: 1 })],
			undefined,
			climate(0, 1),
		);
		let lit = 0;
		let lee = 0;
		for (let k = 0; k < 2_000; k++) {
			const [gx, gy] = [10 + ((k * 0.7548) % 12), 10 + ((k * 0.5698) % 12)];
			const mound = moundAt(gx, gy);
			const { snowOnTrees } = surfaceTonesAt(forest, leafy, gx * GRAIN_M, gy * GRAIN_M, PIXEL_M);
			const toLight = (gx - mound.x) * look.light.x + (gy - mound.y) * look.light.y;
			if (toLight > 0) lit += snowOnTrees;
			else lee += snowOnTrees;
		}
		expect(lit).toBeGreaterThan(lee * 1.5);
	});

	it('colors low ground a cold climate’s in the cold, wet or dry', () => {
		expect(lowIn(COLD_AT, 0)).toEqual([...LOW_COLD]);
		expect(lowIn(COLD_AT, 1)).toEqual([...LOW_COLD]);
	});

	it('colors soaked low ground a hot climate’s in the heat, and leaves dry low ground its dry color', () => {
		expect(lowIn(HOT_AT, 1)).toEqual([...LOW_HOT]);
		expect(lowIn(HOT_AT, 0)).toEqual([...LOW_DRY]);
		const mild = (COOL_AT + WARM_AT) / 2;
		expect(lowIn(mild, 1)).toEqual([...LOW_WET]);
		expect(lowIn(mild, 0)).toEqual([...LOW_DRY]);
	});

	it('colors trees by the climate as it does low ground', () => {
		const redOf = (warmth: number, wetness: number) => {
			const forest = groundSource(
				[tile(() => 0, FAR_INLAND, { canopy: 1 })],
				undefined,
				climate(warmth, wetness),
			);
			const pixels = surfaceRaster(forest, coverOnly, palette, bounds, SIZE, SIZE);
			let red = 0;
			for (let k = 0; k < SIZE * SIZE; k++) red += (pixels[k * 4] ?? 0) / (SIZE * SIZE);
			return red;
		};
		const mild = (COOL_AT + WARM_AT) / 2;
		// The cold canopy is the least red, the hot one less red than the mild, the dry the most.
		expect(redOf(COLD_AT, 1)).toBeLessThan(redOf(mild, 1));
		expect(redOf(COLD_AT, 0)).toBeCloseTo(redOf(COLD_AT, 1), 6);
		expect(redOf(HOT_AT, 1)).toBeLessThan(redOf(mild, 1));
		// Dry trees keep their dry color in the heat: redder than the soaked ones beside them.
		expect(redOf(HOT_AT, 0)).toBeGreaterThan(redOf(HOT_AT, 1) + 20);
	});

	// Regression: every tree of a cold climate had one color, and only the snow told them apart.
	it('gives each tree a color a little off the next one’s, in the cold as far as in a mild climate', () => {
		const TREES = 60;
		const unlit: TerrainLook = { ...coverOnly, canopy: { ...coverOnly.canopy, relief: 0 } };
		const { grainM } = unlit.canopy;
		/** How far apart the reds of these trees lie, each read at the middle of its crown. */
		const spreadAt = (warmth: number) => {
			const forest = groundSource(
				[tile(() => 0, FAR_INLAND, { canopy: 1 })],
				undefined,
				climate(warmth, 0.5),
			);
			const reds = Array.from({ length: TREES }, (_, k) => {
				const mound = moundAt((k % 10) + 0.5, Math.floor(k / 10) + 0.5);
				const [x, y, half] = [mound.x * grainM, mound.y * grainM, grainM / 100];
				const middle = { minX: x - half, minY: y - half, maxX: x + half, maxY: y + half };
				return surfaceRaster(forest, unlit, palette, middle, 1, 1)[0] ?? 0;
			});
			return Math.max(...reds) - Math.min(...reds);
		};
		const mild = spreadAt((COOL_AT + WARM_AT) / 2);
		expect(mild).toBeGreaterThan(5);
		expect(Math.abs(spreadAt(COLD_AT) - mild)).toBeLessThanOrEqual(2);
	});

	describe('snow on steep ground', () => {
		const SHED = 0.6;
		const shedding: TerrainLook = { ...look, snow: { ...look.snow, opacity: 1, shed: SHED } };
		/** Snow on ground rising eastward at this slope as it is lit, in a climate cold enough for all of it. */
		const snowOn = (litSlope: number, terrain = shedding) =>
			surfaceTonesAt(
				groundSource([tile((x) => (x * litSlope) / look.exaggeration)], undefined, climate(0, 0)),
				terrain,
				CENTER,
				CENTER,
				PIXEL_M,
			).snow;

		it('lies in full on level and gentle ground', () => {
			expect(snowOn(0)).toBe(1);
			expect(snowOn(SNOW_STEEPEST / 2)).toBeCloseTo(1, 6);
		});

		it('is shed by its share where the ground is as steep as snow holds, and beyond', () => {
			expect(snowOn(SNOW_STEEPEST)).toBeCloseTo(1 - SHED, 6);
			expect(snowOn(SNOW_STEEPEST * 3)).toBeCloseTo(1 - SHED, 6);
			const partWay = snowOn(SNOW_STEEPEST * 0.75);
			expect(partWay).toBeLessThan(1);
			expect(partWay).toBeGreaterThan(1 - SHED);
		});

		it('is not shed at all by a look that sheds none', () => {
			const holding: TerrainLook = { ...look, snow: { ...look.snow, opacity: 1, shed: 0 } };
			expect(snowOn(SNOW_STEEPEST * 3, holding)).toBe(1);
		});
	});

	describe('ice on water', () => {
		const ICE_OPACITY = 0.8;
		const FLOE_M = TILE_M / 8;
		const icy: TerrainLook = {
			...look,
			ice: { ...look.ice, opacity: ICE_OPACITY },
			water: { ...look.water, wanderM: FLOE_M },
		};
		/** Open water, colder to the north: warmth by the sea rises with every tile's width south. */
		const PER_TILE = ICE.wander / 2;
		const ROWS = 40;
		const colderNorth: ClimateField = {
			cellM: TILE_M,
			originI: -1,
			originJ: -1,
			width: 3,
			height: ROWS,
			wetness: new Float32Array(ROWS * 3),
			warmth: Float32Array.from({ length: ROWS * 3 }, (_, k) => (Math.floor(k / 3) - 1) * PER_TILE),
			coolingPerM: 0,
			key: 'colder north',
		};
		const sea = groundSource([], undefined, colderNorth);
		/** Where warmth by the sea is the ice's limit: rows are centered half a tile in. */
		const EDGE_Y = (ICE_BELOW / PER_TILE + 0.5) * TILE_M;
		/** How far north or south of that the wander can still make ice or open water. */
		const BELT_M = ((ICE.wander * ICE.reach) / PER_TILE) * TILE_M;
		const at = (x: number, y: number, pixelM = PIXEL_M, terrain = icy) =>
			surfaceTonesAt(sea, terrain, x, y, pixelM);
		/** Tones along a line of latitude, a fraction of a floe apart. */
		const along = (y: number) => Array.from({ length: 300 }, (_, k) => at(k * FLOE_M * 0.137, y));

		it('lies over all the water well into the cold, thick here and thin there', () => {
			const sheet = along(EDGE_Y - BELT_M * 1.5);
			for (const { ice, coast, iceRim } of sheet) {
				expect(ice).toBeGreaterThanOrEqual(1 - ICE.thin - 1e-9);
				expect(ice).toBeLessThanOrEqual(1);
				expect(coast).toBe(0);
				expect(iceRim).toBe(0);
			}
			const amounts = sheet.map(({ ice }) => ice);
			expect(Math.max(...amounts) - Math.min(...amounts)).toBeGreaterThan(ICE.thin / 3);
		});

		it('leaves the water open well clear of the cold', () => {
			for (const { ice, coast, iceRim } of along(EDGE_Y + BELT_M * 1.5)) {
				expect(ice).toBe(0);
				expect(coast).toBe(0);
				expect(iceRim).toBe(0);
			}
		});

		it('breaks up at its margin: floes on open water and leads in the ice, along one latitude', () => {
			const margin = along(EDGE_Y);
			const frozen = margin.filter(({ ice }) => ice > 0.5).length;
			const open = margin.filter(({ ice }) => ice === 0).length;
			expect(frozen).toBeGreaterThan(margin.length / 5);
			expect(open).toBeGreaterThan(margin.length / 5);
		});

		it('is mostly ice toward the cold side of its margin and mostly open toward the warm', () => {
			const share = (y: number) => along(y).filter(({ ice }) => ice > 0.5).length / 300;
			expect(share(EDGE_Y - BELT_M * 0.6)).toBeGreaterThan(share(EDGE_Y) + 0.1);
			expect(share(EDGE_Y + BELT_M * 0.6)).toBeLessThan(share(EDGE_Y) - 0.1);
		});

		it('draws its edges as a coast’s: a dark line on the water beside it, a rim on the ice', () => {
			const margin = along(EDGE_Y);
			const lined = margin.filter(({ ice, coast }) => ice === 0 && coast > 0);
			const rimmed = margin.filter(({ ice, iceRim }) => ice > 0.5 && iceRim !== 0);
			expect(lined.length).toBeGreaterThan(0);
			expect(rimmed.length).toBeGreaterThan(0);
			for (const { coast } of lined) expect(coast).toBeLessThanOrEqual(ICE.line);
			for (const { iceRim } of rimmed) expect(Math.abs(iceRim)).toBeLessThanOrEqual(ICE.rim);
			// Edges that face the light are lit, those turned from it shaded: both occur.
			expect(rimmed.some(({ iceRim }) => iceRim > 0)).toBe(true);
			expect(rimmed.some(({ iceRim }) => iceRim < 0)).toBe(true);
		});

		it('keeps its edges crisp however large a pixel is: few points lie partly frozen', () => {
			for (const pixelM of [PIXEL_M, PIXEL_M * 4]) {
				const partly = Array.from({ length: 300 }, (_, k) =>
					at(k * FLOE_M * 0.137, EDGE_Y, pixelM),
				).filter(({ ice }) => ice > 0 && ice < 1 - ICE.thin).length;
				expect(partly).toBeLessThan(300 * 0.2 * (pixelM / PIXEL_M));
			}
		});

		it('lies on no water where nothing says how warm it is, or in a look without it', () => {
			const unknown = surfaceTonesAt(groundSource([]), icy, CENTER, CENTER, PIXEL_M);
			expect(unknown).toMatchObject({ ice: 0, iceRim: 0, coast: 0 });
			expect(at(CENTER, EDGE_Y - BELT_M * 2, PIXEL_M, look).ice).toBe(0);
		});

		it('paints the water under it toward the ice’s color by how much lies there', () => {
			const y = EDGE_Y - BELT_M * 1.5;
			const SIZE = 4;
			const frozen = { minX: 0, minY: y, maxX: FLOE_M, maxY: y + FLOE_M };
			const pixelM = FLOE_M / SIZE;
			const [r = 0] = surfaceRaster(sea, icy, palette, frozen, SIZE, SIZE);
			const { ice } = at(pixelM / 2, y + pixelM / 2, pixelM);
			expect(r).toBe(Math.round(DEEP[0] + (ICE_COLOR[0] - DEEP[0]) * ICE_OPACITY * ice));
			const [open = 0] = surfaceRaster(sea, look, palette, frozen, SIZE, SIZE);
			expect(open).toBe(DEEP[0]);
		});
	});

	describe('trees in the cold', () => {
		/** Forest on level ground under one climate, read on the flank of the mound there. */
		const forestIn = (warmth: number) =>
			groundSource([tile(() => 0, FAR_INLAND, { canopy: 1 })], undefined, climate(warmth, 1));
		/** The shade and light at points near the tips of the mounds across a stretch of forest. */
		const nearTips = (warmth: number) => {
			const source = forestIn(warmth);
			let lit = 0;
			for (let k = 0; k < 400; k++) {
				const tones = surfaceTonesAt(
					source,
					look,
					CENTER + (k % 20) * GRAIN_M * 0.31,
					CENTER + Math.floor(k / 20) * GRAIN_M * 0.29,
					PIXEL_M,
				);
				lit += tones.shadow + tones.highlight;
			}
			return lit / 400;
		};

		it('are spires, not crowns: lit and shaded more sharply than the round trees of a mild climate', () => {
			const mild = (COOL_AT + WARM_AT) / 2;
			expect(nearTips(COLD_AT)).toBeGreaterThan(nearTips(mild) * 1.2);
		});

		it('turn from crowns to spires as it grows colder, never back', () => {
			let last = 0;
			for (let warmth = COOL_AT; warmth >= COLD_AT; warmth -= (COOL_AT - COLD_AT) / 5) {
				const sharpness = nearTips(warmth);
				// Give or take which trees the points fall on.
				expect(sharpness).toBeGreaterThanOrEqual(last * 0.97);
				last = sharpness;
			}
		});

		it('stand as densely as any: a cold climate takes no tree away', () => {
			const mild = (COOL_AT + WARM_AT) / 2;
			const canopyOf = (warmth: number) =>
				surfaceTonesAt(forestIn(warmth), look, CENTER, CENTER, PIXEL_M).canopy;
			expect(canopyOf(COLD_AT)).toBe(canopyOf(mild));
		});
	});

	describe('trees in the heat', () => {
		const MILD = (COOL_AT + WARM_AT) / 2;
		const STEPS = 5;
		const POINTS_ACROSS = 40;
		/** Mounds low enough that light and shade grow with their slope all the way up it. */
		const gentle: TerrainLook = { ...look, canopy: { ...look.canopy, relief: 0.1 } };
		const onTop = (inside: number) => inside > 0.6;
		const atRim = (inside: number) => inside > 0 && inside < 0.15;
		const anywhere = (inside: number) => inside > 0;
		const forestIn = (warmth: number) =>
			groundSource([tile(() => 0, FAR_INLAND, { canopy: 1 })], undefined, climate(warmth, 1));
		/**
		 * How strongly a stretch of forest is lit and shaded, on average, at the points of its
		 * mounds that `where` picks: on the trees that stand above the rest, or on the others.
		 */
		const shading = (warmth: number, where: (inside: number) => boolean, emergent = false) => {
			const source = forestIn(warmth);
			let lit = 0;
			let points = 0;
			for (let k = 0; k < POINTS_ACROSS * POINTS_ACROSS; k++) {
				const x = CENTER + (k % POINTS_ACROSS) * GRAIN_M * 0.31;
				const y = CENTER + Math.floor(k / POINTS_ACROSS) * GRAIN_M * 0.29;
				const mound = moundAt(x / GRAIN_M, y / GRAIN_M);
				if (!where(mound.inside) || moundEmergent(mound) !== emergent) continue;
				const tones = surfaceTonesAt(source, gentle, x, y, PIXEL_M);
				lit += tones.shadow + tones.highlight;
				points += 1;
			}
			expect(points).toBeGreaterThan(20);
			return lit / points;
		};

		it('are broad crowns: level across their tops, where a mild climate’s round trees already fall away', () => {
			expect(shading(HOT_AT, onTop)).toBeLessThan(shading(MILD, onTop) * 0.5);
		});

		it('fall steeply at their rims, where round trees level out', () => {
			expect(shading(HOT_AT, atRim)).toBeGreaterThan(shading(MILD, atRim) * 2);
		});

		it('turn from round crowns to broad ones as it grows hotter, never back', () => {
			let last = Number.POSITIVE_INFINITY;
			for (let step = 0; step <= STEPS; step++) {
				const top = shading(WARM_AT + ((HOT_AT - WARM_AT) * step) / STEPS, onTop);
				expect(top).toBeLessThanOrEqual(last);
				last = top;
			}
		});

		it('let a share of the trees stand above the rest: round crowns, taller than a mild climate’s', () => {
			expect(shading(HOT_AT, anywhere, true)).toBeGreaterThan(shading(MILD, anywhere, true) * 1.5);
			const CELLS = 60;
			let standing = 0;
			for (let k = 0; k < CELLS * CELLS; k++) {
				if (moundEmergent(moundAt((k % CELLS) + 0.5, Math.floor(k / CELLS) + 0.5))) standing += 1;
			}
			const share = standing / (CELLS * CELLS);
			expect(share).toBeGreaterThan(GRAIN.emergentShare - 0.03);
			expect(share).toBeLessThan(GRAIN.emergentShare + 0.03);
		});

		it('stand as densely as any: a hot climate takes no tree away', () => {
			const canopyOf = (warmth: number) =>
				surfaceTonesAt(forestIn(warmth), look, CENTER, CENTER, PIXEL_M).canopy;
			expect(canopyOf(HOT_AT)).toBe(canopyOf(MILD));
		});
	});
});

describe('what light and the lie of the ground make of a color', () => {
	const SIZE = 8;
	const bounds = { minX: 0, minY: 0, maxX: TILE_M, maxY: TILE_M };
	/** One climate over the tile: this warm at every height, and soaked. */
	const climate = (warmth: number): ClimateField => ({
		cellM: TILE_M,
		originI: -1,
		originJ: -1,
		width: 3,
		height: 3,
		wetness: new Float32Array(9).fill(1),
		warmth: new Float32Array(9).fill(warmth),
		coolingPerM: 0,
		key: `lit in ${warmth}`,
	});
	const MILD = (COOL_AT + WARM_AT) / 2;
	const drawn = (
		terrain: TerrainLook,
		height: (x: number) => number,
		warmth: number,
		colors = palette,
	) => {
		const land = groundSource([tile(height, FAR_INLAND)], undefined, climate(warmth));
		const pixels = surfaceRaster(land, terrain, colors, bounds, SIZE, SIZE);
		const middle = (SIZE * (SIZE / 2) + SIZE / 2) * 4;
		return [...pixels.subarray(middle, middle + 3)] as [number, number, number];
	};
	/** Ground that climbs to the east, so it faces the light in the west. */
	const facingLight = (x: number) => x * SLOPE;
	const level = () => 0;

	it('lights ground in a lighter tone of its own hue, not in the light’s alone', () => {
		// One green ground at every height, so that all that differs between the two is the light.
		const green = { ...palette, paper: WET };
		const plain: TerrainLook = {
			...look,
			wet: { ...look.wet, opacity: 0 },
			tint: { ...look.tint, opacity: 0 },
		};
		const flat = drawn(plain, level, MILD, green);
		const lit = drawn(plain, facingLight, MILD, green);
		expect(flat).toEqual([...WET]);
		const { highlight } = surfaceTonesAt(
			groundSource([tile(facingLight, FAR_INLAND)], undefined, climate(MILD)),
			plain,
			CENTER,
			CENTER,
			PIXEL_M,
		);
		expect(highlight).toBeGreaterThan(0.3);
		// The light is white here: what it lacks of white is the ground's hue, by the light's share of it.
		const amount = plain.highlight.opacity * highlight;
		for (const [k, channel] of lit.entries()) {
			const own = (WET[k] ?? 0) / Math.max(...WET);
			const light = 255 * (1 - LIT.ownHue * (1 - own));
			expect(Math.abs(channel - ((WET[k] ?? 0) * (1 - amount) + light * amount))).toBeLessThan(2);
		}
	});

	// By night Canvas's amber light lay on snow in tan patches (2026-12-23).
	it('lights snow in the snow’s own color, whatever the light’s, from the first of it', () => {
		const amber = { ...palette, 'relief-light': [255, 180, 60] } as typeof palette;
		const snowy: TerrainLook = { ...look, snow: { ...look.snow, opacity: 1 } };
		const [red, , blue] = drawn(snowy, facingLight, 0, amber);
		expect(red - blue).toBeLessThanOrEqual(Math.max(0, SNOW[0] - SNOW[2]));
		const bare = drawn(look, facingLight, 0, amber);
		expect(bare[0] - bare[2]).toBeGreaterThan(red - blue + 20);
		const lightIn = (warmth: number) =>
			surfaceTonesAt(
				groundSource([tile(level, FAR_INLAND)], undefined, climate(warmth)),
				snowy,
				CENTER,
				CENTER,
				PIXEL_M,
			);
		const first = lightIn(SNOW_BELOW - SNOW_BAND * 0.4);
		expect(first.snowLit).toBeGreaterThan(first.snow * 2);
		expect(lightIn(SNOW_BELOW).snowLit).toBe(0);
	});

	describe('bare rock', () => {
		const rocky: TerrainLook = { ...look, tint: { ...look.tint, fullM: 1e9, onSteep: 0.8 } };
		const STEEP = (ROCK_STEEPEST * 1.2) / look.exaggeration;
		/** Where a sample of the ground lies, so that a crease in it is not evened out. */
		const CREASE = CENTER + CELL_M / 2;
		const rockAt = (height: (x: number) => number, terrain = rocky) =>
			surfaceTonesAt(groundSource([tile(height, FAR_INLAND)]), terrain, CREASE, CREASE, PIXEL_M)
				.tint;

		it('shows on a steep face and on a summit, and leaves a valley’s floor its soil', () => {
			expect(rockAt((x) => x * STEEP)).toBeCloseTo(0.8);
			expect(rockAt((x) => (CREASE - Math.abs(x - CREASE)) * STEEP)).toBeGreaterThan(0.5);
			expect(rockAt((x) => Math.abs(x - CREASE) * STEEP)).toBeLessThan(0.1);
			expect(rockAt(level)).toBe(0);
		});

		it('does not show on ground half as steep, nor in a look that bares none', () => {
			expect(rockAt((x) => (x * ROCK_STEEPEST) / 2 / look.exaggeration)).toBeCloseTo(0);
			expect(
				rockAt((x) => x * STEEP, { ...rocky, tint: { ...rocky.tint, onSteep: 0 } }),
			).toBeCloseTo(0);
		});

		it('takes the color of its climate, as dunes and the shallows do', () => {
			const plain: TerrainLook = {
				...look,
				highlight: { ...look.highlight, opacity: 0 },
				shadow: { ...look.shadow, opacity: 0 },
				tint: { ...look.tint, opacity: 1, fullM: 1 },
				dunes: { ...look.dunes, opacity: 1, relief: 0 },
			};
			const high = () => 10;
			expect(drawn(plain, high, COLD_AT)).toEqual([...ROCK_COLD]);
			expect(drawn(plain, high, MILD)).toEqual([...ROCK]);
			expect(drawn(plain, high, HOT_AT)).toEqual([...ROCK_HOT]);
			const on = (cover: { flat?: number }, inland: number, warmth: number) => {
				const land = groundSource([tile(level, inland, cover)], undefined, climate(warmth));
				return [...surfaceRaster(land, plain, palette, bounds, SIZE, SIZE).subarray(0, 3)];
			};
			for (const [warmth, sand, shallows] of [
				[COLD_AT, SAND_COLD, SHALLOW_COLD],
				[MILD, SAND, SHALLOW],
				[HOT_AT, SAND_HOT, SHALLOW_HOT],
			] as const) {
				expect(on({ flat: -1 }, FAR_INLAND, warmth)).toEqual([...sand]);
				const { shallowCold, shallowHot } = surfaceTonesAt(
					groundSource([tile(level, -FAR_INLAND)], undefined, climate(warmth)),
					plain,
					CENTER,
					CENTER,
					PIXEL_M,
				);
				const shown = SHALLOW.map(
					(channel, k) =>
						channel * (1 - shallowCold - shallowHot) +
						(SHALLOW_COLD[k] ?? 0) * shallowCold +
						(SHALLOW_HOT[k] ?? 0) * shallowHot,
				);
				shown.forEach((channel, k) => {
					expect(channel).toBeCloseTo(shallows[k] ?? 0);
				});
			}
		});
	});
});

describe('the trees of a forest', () => {
	const ACROSS = 50;
	const mounds = Array.from({ length: ACROSS * ACROSS }, (_, k) =>
		moundAt((k % ACROSS) + 0.5, Math.floor(k / ACROSS) + 0.5),
	);
	const coldOf = (cold: number) =>
		mounds.map((mound) => treeClimate(mound, { cold, hot: 0, wetness: 0.5 }).cold);

	it('are all of one kind well inside a climate', () => {
		expect(new Set(coldOf(0))).toEqual(new Set([0]));
		expect(new Set(coldOf(1))).toEqual(new Set([1]));
	});

	it('are of both kinds where two climates meet, few of them between, each kind by its share', () => {
		for (const share of [0.25, 0.5, 0.75]) {
			const kinds = coldOf(share);
			const between = kinds.filter((cold) => cold > 0 && cold < 1).length / kinds.length;
			expect(between).toBeLessThan(GRAIN.kindEase + 0.05);
			const mean = kinds.reduce((sum, cold) => sum + cold, 0) / kinds.length;
			expect(Math.abs(mean - share)).toBeLessThan(0.12);
		}
	});

	it('stray in color by no more than their share, and never past parched or soaked', () => {
		for (const wetness of [0, 0.5, 1]) {
			const own = mounds.map((mound) => treeClimate(mound, { cold: 0, hot: 0, wetness }).wetness);
			for (const each of own) {
				expect(Math.abs(each - wetness)).toBeLessThanOrEqual(GRAIN.stray / 2);
				expect(each).toBeGreaterThanOrEqual(0);
				expect(each).toBeLessThanOrEqual(1);
			}
			expect(new Set(own).size).toBeGreaterThan(100);
		}
	});

	it('hold more or less of the snow than one another, by no more than a set share, and as much together', () => {
		const held = mounds.map(treeSnow);
		expect(Math.min(...held)).toBeGreaterThanOrEqual(1 - GRAIN.snowStray);
		expect(Math.max(...held)).toBeLessThanOrEqual(1 + GRAIN.snowStray);
		expect(new Set(held).size).toBeGreaterThan(100);
		expect(held.reduce((sum, each) => sum + each, 0) / held.length).toBeCloseTo(1, 1);
	});
});

describe('farmland', () => {
	const farmed = groundSource([tile(() => 0, FAR_INLAND, { canopy: -1 })]);
	const at = (x: number, y: number, pixelM = CELL_M / 20) =>
		surfaceTonesAt(farmed, look, x, y, pixelM);
	const SPOTS = Array.from(
		{ length: 400 },
		(_, k) => [TILE_M * (0.2 + 0.6 * ((k * 0.618) % 1)), TILE_M * (0.2 + 0.6 * (k / 400))] as const,
	);

	it('puts every point in one kind of field, and shows all three', () => {
		const seen = { inLeaf: 0, inGrain: 0, plowed: 0 };
		for (const [x, y] of SPOTS) {
			const tones = at(x, y);
			expect(tones.inLeaf + tones.inGrain + tones.plowed).toBeCloseTo(1);
			for (const kind of ['inLeaf', 'inGrain', 'plowed'] as const) seen[kind] += tones[kind];
			expect(tones.canopy).toBe(0);
		}
		expect(Math.min(seen.inLeaf, seen.inGrain, seen.plowed)).toBeGreaterThan(SPOTS.length / 12);
	});

	it('has hedges between its fields, on a small share of the ground', () => {
		const hedged = SPOTS.filter(([x, y]) => at(x, y).hedge > 0.5).length;
		expect(hedged).toBeGreaterThan(0);
		expect(hedged).toBeLessThan(SPOTS.length / 2);
	});

	it('gives each field a tone of its own, the same all over it, within a small spread', () => {
		const tones = SPOTS.map(([x, y]) => at(x, y).fieldTone);
		for (const tone of tones) expect(Math.abs(tone)).toBeLessThanOrEqual(FIELDS.toneSpread);
		const apart = new Set(tones.map((tone) => tone.toFixed(4)));
		expect(apart.size).toBeGreaterThan(20);
		// A step far smaller than a field nearly always lands in the same one, in the same tone.
		const step = look.fields.shortM / 50;
		const same = SPOTS.filter(([x, y]) => at(x, y).fieldTone === at(x + step, y).fieldTone).length;
		expect(same / SPOTS.length).toBeGreaterThan(0.9);
	});

	it('settles to an even tone where fields are finer than a pixel', () => {
		const first = at(CENTER, CENTER, look.fields.shortM * 2);
		for (const [x, y] of SPOTS.slice(0, 20)) {
			const tones = at(x, y, look.fields.shortM * 2);
			expect(tones.inLeaf).toBeCloseTo(first.inLeaf);
			expect(tones.hedge).toBe(0);
		}
	});

	describe('in other climates', () => {
		const NONE = 0;
		const FULL = 1;
		const climate = (warmth: number, wetness: number): ClimateField => ({
			cellM: TILE_M * 4,
			originI: -1,
			originJ: -1,
			width: 3,
			height: 3,
			wetness: new Float32Array(9).fill(wetness),
			warmth: new Float32Array(9).fill(warmth),
			coolingPerM: 0,
			key: `climate ${warmth} ${wetness}`,
		});
		const tonesIn = (warmth: number, wetness: number, pixelM = CELL_M / 20) => {
			const source = groundSource(
				[tile(() => 0, FAR_INLAND, { canopy: -1 })],
				undefined,
				climate(warmth, wetness),
			);
			return SPOTS.map(([x, y]) => surfaceTonesAt(source, look, x, y, pixelM));
		};
		const MILD = (COOL_AT + WARM_AT) / 2;
		const sum = (tones: SurfaceTones[], kind: 'inLeaf' | 'inGrain' | 'plowed' | 'hedge') =>
			tones.reduce((total, each) => total + each[kind], 0);

		it('has more bare fields in the cold, more in leaf in wet heat and more grain in dry heat', () => {
			/** The share of the farmed ground with a crop, near and from afar. */
			const shareOf = (
				warmth: number,
				wetness: number,
				kind: 'inLeaf' | 'inGrain' | 'plowed',
				pixelM?: number,
			) => {
				const tones = tonesIn(warmth, wetness, pixelM);
				return (
					sum(tones, kind) / (sum(tones, 'inLeaf') + sum(tones, 'inGrain') + sum(tones, 'plowed'))
				);
			};
			for (const pixelM of [CELL_M / 20, look.fields.shortM * 2]) {
				const mild = (kind: 'inLeaf' | 'inGrain' | 'plowed') => shareOf(MILD, FULL, kind, pixelM);
				expect(shareOf(0, FULL, 'plowed', pixelM)).toBeGreaterThan(mild('plowed') * 1.5);
				expect(shareOf(1, FULL, 'inLeaf', pixelM)).toBeGreaterThan(mild('inLeaf') * 1.3);
				expect(shareOf(1, NONE, 'inGrain', pixelM)).toBeGreaterThan(mild('inGrain') * 1.2);
			}
		});

		it('takes on the ground’s color in the cold and in the heat, by the look’s two amounts', () => {
			const farmedIn = (warmth: number) => {
				const [first] = tonesIn(warmth, FULL);
				return (first?.inLeaf ?? 0) + (first?.inGrain ?? 0) + (first?.plowed ?? 0);
			};
			expect(farmedIn(MILD)).toBeCloseTo(1);
			expect(farmedIn(0)).toBeCloseTo(1 - look.fields.coldCast);
			expect(farmedIn(1)).toBeCloseTo(1 - look.fields.hotCast);
		});

		it('shows its hedges through snow', () => {
			const snowed = tonesIn(0, FULL);
			const bare = tonesIn(MILD, FULL);
			expect(snowed.every(({ snow }) => snow === 1)).toBe(true);
			expect(sum(snowed, 'hedge')).toBeCloseTo(sum(bare, 'hedge') * FIELDS.hedgeInSnow);
			expect(sum(snowed, 'hedge')).toBeGreaterThan(0);
		});

		/** Any hash of two whole numbers and a salt will do: this one is uniform in [0, 1). */
		const hashed = (i: number, j: number, salt: number) => {
			let h = Math.imul(i, 0x9e3779b1) ^ Math.imul(j, 0x85ebca77) ^ salt;
			h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
			h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
			return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
		};

		it('grows one crop in each field, also where the climate changes across it', () => {
			// The climate jumps from cold to hot at x = 0, which runs through the middle of some fields.
			const jump = (x: number) => ({ cold: x < 0 ? 1 : 0, hot: x < 0 ? 0 : 1, wetness: 1 });
			const STEP_M = look.fields.hedgeM / 4;
			const kindAt = (x: number, y: number) =>
				fieldTonesAt(x, y, look.fields, STEP_M / 10, 1, () => 1, jump, hashed);
			let changes = 0;
			for (let row = 0; row < 40; row++) {
				const y = row * look.fields.shortM * 0.7;
				let before = kindAt(-look.fields.longM * 2, y);
				for (let x = -look.fields.longM * 2; x < look.fields.longM * 2; x += STEP_M) {
					const here = kindAt(x, y);
					const same = here.leaf === before.leaf && here.grain === before.grain;
					// A crop only ever changes at a hedge.
					if (!same) {
						changes += 1;
						expect(Math.max(here.hedge, before.hedge), `${x}, ${y}`).toBeGreaterThan(0.5);
					}
					before = here;
				}
			}
			expect(changes).toBeGreaterThan(40);
		});
	});

	it('is not there where there is none, nor under trees', () => {
		for (const canopy of [0, 1]) {
			const other = groundSource([tile(() => 0, FAR_INLAND, { canopy })]);
			const tones = surfaceTonesAt(other, look, CENTER, CENTER, PIXEL_M);
			expect([tones.inLeaf, tones.inGrain, tones.plowed, tones.hedge]).toEqual([0, 0, 0, 0]);
		}
	});
});

describe('dunes', () => {
	const sand = groundSource([tile(() => 0, FAR_INLAND, { flat: -1 })]);
	const bare = groundSource([tile(() => 0, FAR_INLAND)]);
	const ALONG = 600;
	const across = (source: typeof sand, pixelM: number) =>
		Array.from({ length: ALONG }, (_, k) => {
			const m = TILE_M * (0.2 + (0.6 * k) / ALONG);
			return surfaceTonesAt(source, look, m, m, pixelM);
		});

	it('are sand all over, and lit on one side and dark on the other', () => {
		const tones = across(sand, CELL_M / 20);
		for (const { sand: amount, flat } of tones) {
			expect(amount).toBeCloseTo(1);
			// Dunes lie over low ground: its tone does not show through them.
			expect(flat).toBe(0);
		}
		expect(Math.max(...tones.map(({ shadow }) => shadow))).toBeGreaterThan(0.1);
		expect(Math.max(...tones.map(({ highlight }) => highlight))).toBeGreaterThan(0.02);
		expect(Math.max(...across(bare, CELL_M / 20).map(({ shadow }) => shadow))).toBeCloseTo(0);
	});

	it('lie smooth where they are finer than a pixel', () => {
		for (const { shadow } of across(sand, look.dunes.lengthM * 2)) expect(shadow).toBeCloseTo(0);
	});
});
