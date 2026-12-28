import { describe, expect, it } from 'vitest';
import {
	groundSource,
	SURFACE_MARGIN,
	SURFACE_SAMPLES,
	SURFACE_TILE_CELLS,
	type SurfaceTile,
} from './ground';
import type { ColorRole, InkedLook, TerrainLook } from './index';
import { layeredNoise } from './noise';
import { INKED, type Rgb, surfaceRaster, surfaceTonesAt } from './surface';

const CELL_M = 2_000;
const TILE_M = CELL_M * SURFACE_TILE_CELLS;
const CENTER = TILE_M / 2;
const PIXEL_M = 500;
const LIGHT_LENGTH = Math.sqrt(1 + 0.09 + 1.21);
const STEPS: readonly [number, number] = [0.38, 0.66];
const TONES: readonly [number, number, number] = [0, 0.55, 1];
const SOFTNESS = 0.04;
const COAST_WIDTH_M = 6_000;
const LIT_SHARE = 0.35;
const HATCH_SPACING_M = 6 * PIXEL_M;

const UNPAINTED = { lengthM: CELL_M * 3, widthM: CELL_M, along: { x: 1, y: 0 }, wobble: 0 };

const INKED_LOOK: InkedLook = {
	lineOpacity: 1,
	slopeCells: 1,
	light: {
		steps: STEPS,
		tones: TONES,
		litFrom: 0.35,
		lit: 0.75,
		softness: SOFTNESS,
		litSoftness: SOFTNESS,
	},
	edge: { least: 0.5, fadeShare: 0.15 },
	outline: { widthM: PIXEL_M * 2, window: 0.25, fadeM: CELL_M, fadeFrom: 0.5 },
	forestLine: { at: 0.5, widthM: CELL_M * 3 },
	crown: { widthM: PIXEL_M, litShare: 0 },
	realmBand: { strength: 0.3, widthM: CELL_M * 3 },
	hatch: {
		from: 0.5,
		opacity: 0.9,
		softness: 0.35,
		spacingM: HATCH_SPACING_M,
		across: { x: Math.SQRT1_2, y: Math.SQRT1_2 },
		crossAcross: { x: Math.SQRT1_2, y: -Math.SQRT1_2 },
		crossFrom: 0.9,
		least: 0.2,
		most: 0.6,
		wobble: 0,
		wobbleSpacings: 6,
	},
	// No paint: the light's steps, the lines and the hatching are read on their own.
	paint: {
		stroke: UNPAINTED,
		turned: UNPAINTED,
		turnPatchM: TILE_M,
		turnSharpness: 0,
		strength: 0,
		ragged: 0,
		patchM: TILE_M,
		warm: 0,
		cool: 0,
		water: UNPAINTED,
		waterRagged: 0,
		waterStrength: 0,
	},
};

const PRINT: TerrainLook = {
	liftPerM: 0,
	light: { x: -1 / LIGHT_LENGTH, y: 0.3 / LIGHT_LENGTH, z: 1.1 / LIGHT_LENGTH },
	exaggeration: 1,
	hardness: 0,
	shadow: { color: 'relief-shadow', opacity: 0.6 },
	highlight: { color: 'relief-light', opacity: 0.5 },
	wet: { color: 'land-wet', opacity: 0 },
	ground: {
		cold: { dry: 'paper', wet: 'paper' },
		hot: { dry: 'paper', wet: 'paper' },
		coldAt: 0.1,
		coolAt: 0.3,
		warmAt: 0.7,
		hotAt: 0.9,
	},
	snow: { color: 'snow', opacity: 0, below: 0, band: 0.1, steepest: 2, shed: 0, onTrees: 0 },
	ice: { color: 'sea-ice', opacity: 0, below: 0 },
	tint: {
		color: 'relief-tint',
		cold: 'relief-tint-cold',
		hot: 'relief-tint-hot',
		opacity: 0,
		fullM: 2_000,
		steepest: 1,
		onSteep: 0,
	},
	canopy: {
		color: 'cover-canopy',
		dry: 'cover-canopy',
		cold: 'cover-canopy',
		hot: 'cover-canopy',
		opacity: 0.8,
		grainM: CELL_M,
		relief: 0.5,
	},
	flat: {
		color: 'relief-low',
		dry: 'relief-low',
		cold: 'relief-low',
		hot: 'relief-low',
		opacity: 0,
	},
	fields: {
		leaf: 'field-leaf',
		grain: 'field-grain',
		plowed: 'field-plowed',
		line: 'field-line',
		opacity: 0,
		coldCast: 0.5,
		hotCast: 0.3,
		districtM: CELL_M * 21,
		largestM: CELL_M * 7.2,
		lineM: CELL_M * 0.11,
		rowM: CELL_M * 0.5,
		rows: 0.1,
	},
	dunes: {
		color: 'sand',
		cold: 'sand-cold',
		hot: 'sand-hot',
		opacity: 0,
		lengthM: CELL_M * 4.5,
		relief: 0.2,
		wind: { x: 0.8, y: 0.6 },
	},
	edge: { color: 'relief-edge', opacity: 0.9, widthM: CELL_M },
	water: {
		shallow: 'water-shallow',
		cold: 'water-shallow-cold',
		hot: 'water-shallow-hot',
		deep: 'water-deep',
		deepAtM: 3_000,
		bands: 0,
		wander: 0,
		wanderM: TILE_M,
	},
	coast: { color: 'coast', opacity: 1, widthM: COAST_WIDTH_M, litShare: LIT_SHARE },
	grain: { strength: 0, sizeM: TILE_M },
	realm: {
		band: 0.3,
		bandM: CELL_M * 6,
		strip: 0,
		stripM: 0,
		line: { color: 'border', opacity: 1, widthM: CELL_M },
		colors: ['realm-1'],
	},
};
const INKED_PRINT: TerrainLook = { ...PRINT, inked: INKED_LOOK };

/** A tile from a height function, how far each point lies from the shore and how densely trees grow, in cells. */
function tile(
	height: (x: number, y: number) => number,
	inland: (x: number, y: number) => number = () => 1,
	canopy?: (x: number, y: number) => number,
): SurfaceTile {
	const heights = new Float32Array(SURFACE_SAMPLES * SURFACE_SAMPLES);
	const shore = new Float32Array(heights.length);
	const trees = new Float32Array(heights.length);
	for (let b = 0; b < SURFACE_SAMPLES; b++) {
		for (let a = 0; a < SURFACE_SAMPLES; a++) {
			const x = (a - SURFACE_MARGIN + 0.5) * CELL_M;
			const y = (b - SURFACE_MARGIN + 0.5) * CELL_M;
			const k = b * SURFACE_SAMPLES + a;
			heights[k] = height(x, y);
			shore[k] = inland(x, y);
			trees[k] = canopy ? canopy(x, y) : 0;
		}
	}
	return {
		ti: 0,
		tj: 0,
		cellM: CELL_M,
		heights,
		inland: shore,
		...(canopy ? { canopy: trees } : {}),
		maxHeightM: Math.max(...heights),
	};
}

/** Ground falling away to the east, the side turned from the light, this steeply. */
const facingEast = (slope: number) => groundSource([tile((x) => (TILE_M - x) * slope)]);

describe('an inked surface', () => {
	it('lays its light in level steps, eased only where shade is near a step', () => {
		let level = 0;
		for (let slope = 0; slope <= 3; slope += 0.02) {
			const source = facingEast(slope);
			const shade = surfaceTonesAt(source, PRINT, CENTER, CENTER, PIXEL_M).shadow;
			const stepped = surfaceTonesAt(source, INKED_PRINT, CENTER, CENTER, PIXEL_M).shadow;
			if (STEPS.every((step) => Math.abs(shade - step) > SOFTNESS)) {
				expect(TONES.some((tone) => Math.abs(stepped - tone) < 1e-9)).toBe(true);
				level += 1;
			}
		}
		expect(level).toBeGreaterThan(100);
	});

	// Regression: the light falls in steps here, which turned rows into black specks.
	it('paints the rows of a field, which a print shows in its light', () => {
		const farmed = groundSource([
			tile(
				() => 0,
				() => 1,
				() => -1,
			),
		]);
		const { rowM } = PRINT.fields;
		const across = (look: TerrainLook) =>
			Array.from({ length: 800 }, (_, k) => {
				const x = TILE_M * 0.2 + (k * rowM) / 5;
				const fields = { ...look.fields, opacity: 1, rows: 0.4 };
				return surfaceTonesAt(farmed, { ...look, fields }, x, CENTER, rowM / 10);
			});
		const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
		const [printed, inked] = [across(PRINT), across(INKED_PRINT)];
		expect(spread(printed.map(({ shadow }) => shadow))).toBeGreaterThan(0.1);
		expect(spread(inked.map(({ shadow }) => shadow))).toBeCloseTo(0);
		expect(spread(inked.map(({ fieldTone }) => fieldTone))).toBeGreaterThan(
			spread(printed.map(({ fieldTone }) => fieldTone)) + 0.1,
		);
	});

	it('draws the coast as a solid line, edged over a pixel, thick where the land shades it', () => {
		// Land west of a straight shore down the middle, the light from the west: the bank shades its water.
		const shore = groundSource([
			tile(
				() => 0,
				(x) => (CENTER - x) / CELL_M,
			),
		]);
		const line = (offshoreM: number, look: TerrainLook) =>
			surfaceTonesAt(shore, look, CENTER + offshoreM, CENTER, PIXEL_M).coast;
		const reachM = COAST_WIDTH_M * (LIT_SHARE + (1 - LIT_SHARE) * 0.8);
		expect(line(reachM / 2, INKED_PRINT)).toBe(1);
		expect(line(reachM / 2, PRINT)).toBeLessThan(1);
		expect(line(COAST_WIDTH_M + PIXEL_M, INKED_PRINT)).toBe(0);
	});

	it('hatches deep shadow as lines where they can be drawn, and as their even tone where they cannot', () => {
		const steep = facingEast(3);
		const across = (pixelM: number) =>
			Array.from(
				{ length: 40 },
				(_, k) =>
					surfaceTonesAt(steep, INKED_PRINT, CENTER + (k * PIXEL_M) / 4, CENTER, pixelM).hatch,
			);
		const drawn = across(PIXEL_M);
		expect(Math.max(...drawn)).toBe(1);
		expect(Math.min(...drawn)).toBe(0);
		const fine = across(HATCH_SPACING_M / (INKED.hatchFromPx - INKED.hatchRangePx));
		expect(Math.max(...fine) - Math.min(...fine)).toBeLessThan(1e-9);
		expect(fine[0]).toBeGreaterThan(0);
	});

	// Regression: half of a spire is in deep shade, and crossed hatching made a snowy forest look like camouflage.
	it('shades trees under snow in the even tone of their hatching, and hatches them where none lies, as it does snowy ground', () => {
		const snowy: TerrainLook = {
			...INKED_PRINT,
			snow: { ...INKED_PRINT.snow, opacity: 1, below: 0.5 },
		};
		/** How a steep slope away from the light is hatched in a climate this warm: on average, and how far points lie from that. */
		const hatched = (warmth: number, trees: number) => {
			const slope = groundSource(
				[
					tile(
						(x) => (TILE_M - x) * 3,
						() => 1,
						() => trees,
					),
				],
				undefined,
				{
					cellM: TILE_M,
					originI: -1,
					originJ: -1,
					width: 3,
					height: 3,
					wetness: new Float32Array(9),
					warmth: new Float32Array(9).fill(warmth),
					coolingPerM: 0,
					key: `climate ${warmth}`,
				},
			);
			const points = 400;
			const drawn = Array.from({ length: points }, (_, k) => {
				const x = CENTER + (k % 20) * PIXEL_M;
				const y = CENTER + Math.floor(k / 20) * PIXEL_M;
				return surfaceTonesAt(slope, snowy, x, y, PIXEL_M).hatch;
			});
			const mean = drawn.reduce((sum, each) => sum + each, 0) / points;
			const spread = drawn.reduce((sum, each) => sum + Math.abs(each - mean), 0) / points;
			return { mean, spread };
		};
		const open = hatched(1, 1);
		const underSnow = hatched(0, 1);
		expect(underSnow.spread).toBeLessThan(open.spread / 2);
		expect(underSnow.mean).toBeGreaterThan(open.mean / 2);
		expect(hatched(0, 0)).toEqual(hatched(1, 0));
	});

	it('lays no hatching or ink on ground the light reaches', () => {
		const flat = groundSource([tile(() => 0)]);
		const tones = surfaceTonesAt(flat, INKED_PRINT, CENTER, CENTER, PIXEL_M);
		expect(tones.hatch).toBe(0);
		expect(tones.ink).toBe(0);
		expect(tones.shadow).toBe(0);
	});

	it('draws a line along a forest’s edge, where its cover is the line’s, while its crowns are too small to outline', () => {
		// Cover thinning from full in the west to none in the east, on level ground.
		const thinning = groundSource([
			tile(
				() => 0,
				() => 1,
				(x) => Math.min(1, Math.max(0, 1 - x / TILE_M)),
			),
		]);
		// Wide pixels: the grain's crowns are under a pixel and get no line of their own.
		const pixelM = CELL_M;
		const inkAt = (x: number) => surfaceTonesAt(thinning, INKED_PRINT, x, CENTER, pixelM).ink;
		expect(inkAt(CENTER)).toBeGreaterThan(0.9);
		expect(inkAt(CENTER - TILE_M / 4)).toBe(0);
		expect(inkAt(CENTER + TILE_M / 4)).toBe(0);
	});

	it('is drawn alike a few rows at a time and all at once', () => {
		const source = groundSource([
			tile(
				(x, y) => 400 * Math.sin(x / 9_000) * Math.cos(y / 7_000) + 400,
				(x) => (TILE_M * 0.8 - x) / CELL_M,
			),
		]);
		const colors = new Proxy({} as Record<ColorRole, Rgb>, { get: () => [120, 110, 100] });
		const bounds = { minX: 0, minY: 0, maxX: TILE_M, maxY: TILE_M };
		const size = 48;
		const whole = surfaceRaster(source, INKED_PRINT, colors, bounds, size, size);
		const half = size / 2;
		const first = surfaceRaster(source, INKED_PRINT, colors, bounds, size, size, {
			from: 0,
			to: half,
		});
		const second = surfaceRaster(source, INKED_PRINT, colors, bounds, size, size, {
			from: half,
			to: size,
		});
		expect(Uint8Array.from([...first, ...second])).toEqual(whole);
	});
});

describe('layered noise', () => {
	it('reads the same at a point whatever sizes of texture were read before it', () => {
		const fresh = layeredNoise(3.7, 9.1, 0.05, 3);
		for (let k = 0; k < 20; k++) layeredNoise(k, k, 0.01 * k, 3);
		expect(layeredNoise(3.7, 9.1, 0.05, 3)).toBe(fresh);
	});
});
