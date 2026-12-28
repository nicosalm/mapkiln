import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
	groundSource,
	REALMS,
	realmBetween,
	SURFACE_MARGIN,
	SURFACE_SAMPLES,
	SURFACE_TILE_CELLS,
	type SurfaceTile,
	type TileRealms,
} from './ground';
import type { ColorRole, TerrainLook } from './index';
import { type Rgb, surfaceRaster, surfaceTonesAt } from './surface';

const S = SURFACE_SAMPLES;
const CELL_M = 2_000;
const TILE_M = CELL_M * SURFACE_TILE_CELLS;
const BAND = 0.34;
const BAND_M = 34_000;
const STRIP = 0.3;
const STRIP_M = 7_000;
const LINE_M = 2_200;
const LINE_OPACITY = 0.75;
/** Fine enough that a band's edges and a border's line are drawn at full strength inside them. */
const PIXEL_M = CELL_M / 8;
const FAR_CELLS = 20;
const ROSE: Rgb = [200, 86, 108];
const AMBER: Rgb = [217, 154, 46];
const BORDER: Rgb = [58, 47, 42];
const PAPER: Rgb = [250, 250, 250];
const WATER: Rgb = [200, 210, 220];

const flatLook = (color: ColorRole) => ({ color, opacity: 0 });
/** A light that stands at a slant: level ground under it is neither lit nor shaded. */
const LIGHT = { x: -0.6, y: 0, z: 0.8 };
const look: TerrainLook = {
	liftPerM: 0,
	light: LIGHT,
	exaggeration: 0,
	hardness: 0,
	shadow: flatLook('relief-shadow'),
	highlight: flatLook('relief-light'),
	wet: flatLook('land-wet'),
	ground: {
		cold: { dry: 'paper', wet: 'paper' },
		hot: { dry: 'paper', wet: 'paper' },
		coldAt: 0.1,
		coolAt: 0.3,
		warmAt: 0.7,
		hotAt: 0.9,
	},
	snow: { ...flatLook('snow'), below: 0, band: 1, steepest: 1, shed: 0, onTrees: 0 },
	ice: { ...flatLook('sea-ice'), below: 0 },
	tint: {
		...flatLook('relief-tint'),
		cold: 'relief-tint-cold',
		hot: 'relief-tint-hot',
		fullM: 1,
		steepest: 1,
		onSteep: 0,
	},
	canopy: {
		...flatLook('cover-canopy'),
		dry: 'cover-canopy-dry',
		cold: 'cover-canopy-cold',
		hot: 'cover-canopy-hot',
		grainM: CELL_M,
		relief: 0,
	},
	flat: {
		...flatLook('relief-low'),
		dry: 'relief-low-dry',
		cold: 'relief-low-cold',
		hot: 'relief-low-hot',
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
	edge: { ...flatLook('relief-edge'), widthM: CELL_M },
	water: {
		shallow: 'water-shallow',
		cold: 'water-shallow-cold',
		hot: 'water-shallow-hot',
		deep: 'water-shallow',
		deepAtM: 1,
		bands: 0,
		wander: 0,
		wanderM: TILE_M,
	},
	coast: { ...flatLook('coast'), widthM: CELL_M, litShare: 1 },
	grain: { strength: 0, sizeM: TILE_M },
	realm: {
		band: BAND,
		bandM: BAND_M,
		strip: STRIP,
		stripM: STRIP_M,
		line: { color: 'border', opacity: LINE_OPACITY, widthM: LINE_M },
		colors: ['realm-1', 'realm-2'],
	},
};
const palette = new Proxy(
	{
		paper: PAPER,
		'water-shallow': WATER,
		'realm-1': ROSE,
		'realm-2': AMBER,
		border: BORDER,
	} as Record<string, Rgb>,
	{ get: (colors, role: string) => colors[role] ?? PAPER },
) as Record<ColorRole, Rgb>;

/**
 * A tile whose realms are told from a signed distance in meters to one straight border:
 * `west` holds where it is negative, `east` where it is positive, and the edge runs overland
 * or not. Given `shoreM`, how far a point lies inland of a shore, the land ends there: the shore
 * is the realms' edge too, and no line is drawn on it. Its land lies `inland` cells from the
 * shore everywhere otherwise.
 */
function borderTile(
	signedM: (x: number, y: number) => number,
	{
		west = 1,
		east = 2,
		overland = true,
		inland = 8,
		colors = [1, 2],
		shoreM,
	}: {
		west?: number;
		east?: number;
		overland?: boolean;
		inland?: number;
		colors?: number[];
		shoreM?: (x: number, y: number) => number;
	} = {},
): SurfaceTile {
	const realms: TileRealms = {
		holders: new Uint8Array(S * S),
		colors: Uint8Array.from(colors),
		edges: new Float32Array(S * S),
		toBorder: new Float32Array(S * S).fill(overland ? 0 : REALMS.noBorderCells),
	};
	const inlands = new Float32Array(S * S).fill(inland);
	for (let b = 0; b < S; b++) {
		for (let a = 0; a < S; a++) {
			const x = (a - SURFACE_MARGIN + 0.5) * CELL_M;
			const y = (b - SURFACE_MARGIN + 0.5) * CELL_M;
			const k = b * S + a;
			const signed = signedM(x, y) / CELL_M;
			const ashore = shoreM ? shoreM(x, y) / CELL_M : Number.POSITIVE_INFINITY;
			const edge = Math.min(Math.abs(signed), Math.abs(ashore));
			realms.holders[k] = ashore < 0 ? 0 : signed < 0 ? west : east;
			realms.edges[k] = Math.min(FAR_CELLS, edge);
			if (shoreM) {
				inlands[k] = ashore;
				realms.toBorder[k] = Math.min(REALMS.noBorderCells, Math.abs(signed) - edge);
			}
		}
	}
	return {
		ti: 0,
		tj: 0,
		cellM: CELL_M,
		heights: new Float32Array(S * S),
		inland: inlands,
		realms,
		maxHeightM: 0,
	};
}

const BORDER_X = TILE_M * 0.47;
const MID_Y = TILE_M / 2;
const straight = (x: number) => x - BORDER_X;

describe('whose land a point between samples is', () => {
	const realms: TileRealms = {
		holders: Uint8Array.of(1, 2, 1, 2),
		colors: Uint8Array.of(4, 7),
		edges: Float32Array.of(0.3, 0.7, 0.3, 0.7),
		toBorder: Float32Array.of(4, 0, 4, 0),
	};
	// Four samples in a square: `realmBetween` reads them as the first two of two rows.
	const square = (values: TileRealms): TileRealms => {
		const spread = <A extends Uint8Array | Float32Array>(source: A, empty: A): A => {
			empty[0] = source[0] ?? 0;
			empty[1] = source[1] ?? 0;
			empty[S] = source[2] ?? 0;
			empty[S + 1] = source[3] ?? 0;
			return empty;
		};
		return {
			holders: spread(values.holders, new Uint8Array(S + 2)),
			colors: values.colors,
			edges: spread(values.edges, new Float32Array(S + 2)),
			toBorder: spread(values.toBorder, new Float32Array(S + 2)),
		};
	};

	it('is the holder on whose side of the edge it lies, as deep as it lies there', () => {
		const tile = square(realms);
		const west = realmBetween(tile, 0, 0.1, 0.5);
		expect(west).toMatchObject({ holder: 1, color: 4 });
		expect(west.inside).toBeCloseTo(0.2);
		const east = realmBetween(tile, 0, 0.6, 0.5);
		expect(east).toMatchObject({ holder: 2, color: 7 });
		expect(east.inside).toBeCloseTo(0.3);
		// On the edge itself it lies no way inside either.
		expect(realmBetween(tile, 0, 0.3, 0.2).inside).toBeCloseTo(0);
	});

	it('lies as far from a border that runs overland as the samples say between them', () => {
		const tile = square(realms);
		// Beside a sample whose nearest edge is that border, it is as far off as the point lies inside.
		const east = realmBetween(tile, 0, 1, 0.5);
		expect(east.border).toBeCloseTo(east.inside);
		// Halfway to the samples that say it lies 4 cells farther, it lies half as much farther.
		const middle = realmBetween(tile, 0, 0.5, 0.5);
		expect(middle.border).toBeCloseTo(middle.inside + 2);
	});

	it('is as deep as the samples say where all four have one holder', () => {
		const inner = square({
			holders: Uint8Array.of(3, 3, 3, 3),
			colors: Uint8Array.of(1, 2, 5),
			edges: Float32Array.of(4, 5, 6, 7),
			toBorder: new Float32Array(4).fill(REALMS.noBorderCells),
		});
		expect(realmBetween(inner, 0, 0.5, 0.5)).toEqual({
			holder: 3,
			color: 5,
			inside: 5.5,
			border: 5.5 + REALMS.noBorderCells,
		});
		expect(realmBetween(inner, 0, 0, 0).inside).toBe(4);
	});

	it('finds a straight edge where it lies, whichever way it runs, to the last digit a float holds', () => {
		fc.assert(
			fc.property(
				fc.double({ min: 0, max: Math.PI, noNaN: true }),
				fc.double({ min: -0.6, max: 0.6, noNaN: true }),
				fc.double({ min: 0, max: 1, noNaN: true }),
				fc.double({ min: 0, max: 1, noNaN: true }),
				(angle, offset, fx, fy) => {
					// The edge's signed distance from a point, in cells from the square's middle.
					const signed = (x: number, y: number) =>
						(x - 0.5) * Math.cos(angle) + (y - 0.5) * Math.sin(angle) - offset;
					const corners = [signed(0, 0), signed(1, 0), signed(0, 1), signed(1, 1)];
					const tile = square({
						holders: Uint8Array.from(corners, (d) => (d < 0 ? 1 : 2)),
						colors: Uint8Array.of(1, 2),
						edges: Float32Array.from(corners, Math.abs),
						toBorder: new Float32Array(4),
					});
					const here = signed(fx, fy);
					const read = realmBetween(tile, 0, fx, fy);
					expect(read.inside).toBeCloseTo(Math.abs(here), 5);
					if (Math.abs(here) > 1e-5) expect(read.holder).toBe(here < 0 ? 1 : 2);
				},
			),
		);
	});
});

describe('a realm on its ground', () => {
	const source = groundSource([borderTile(straight)]);
	const tonesAt = (x: number, pixelM = PIXEL_M) => surfaceTonesAt(source, look, x, MID_Y, pixelM);

	it('lays the band of its color inside its edge, strongest there and gone where the band ends', () => {
		const atEdge = tonesAt(BORDER_X - LINE_M);
		expect(atEdge.realm).toBe(1);
		expect(atEdge.band).toBeCloseTo(BAND + STRIP, 1);
		const halfway = tonesAt(BORDER_X - BAND_M / 2);
		// Smoothly: half the way in, half the band is left, and the strip is behind.
		expect(halfway.band).toBeCloseTo(BAND / 2, 5);
		expect(tonesAt(BORDER_X - BAND_M).band).toBeCloseTo(0, 5);
		expect(tonesAt(BORDER_X - BAND_M * 1.05).band).toBe(0);
		// Each side in its own color.
		expect(tonesAt(BORDER_X + BAND_M / 2)).toMatchObject({ realm: 2 });
		expect(tonesAt(BORDER_X + BAND_M / 2).band).toBeCloseTo(BAND / 2, 5);
	});

	it('ends the strip at its width, over one pixel however the map is magnified', () => {
		for (const pixelM of [PIXEL_M, CELL_M, CELL_M * 3]) {
			const withoutStrip = (insideM: number) => BAND * smoothFall(insideM);
			const at = (insideM: number) =>
				tonesAt(BORDER_X - insideM, pixelM).band - withoutStrip(insideM);
			expect(at(STRIP_M - pixelM)).toBeCloseTo(STRIP, 5);
			expect(at(STRIP_M)).toBeCloseTo(STRIP / 2, 5);
			expect(at(STRIP_M + pixelM)).toBeCloseTo(0, 5);
		}
	});

	it('draws a line on a border that runs overland, as wide as the look says, and none on one that does not', () => {
		expect(tonesAt(BORDER_X).border).toBe(1);
		expect(tonesAt(BORDER_X - LINE_M / 4).border).toBe(1);
		expect(tonesAt(BORDER_X + LINE_M / 2).border).toBeCloseTo(0.5, 5);
		expect(tonesAt(BORDER_X + LINE_M).border).toBe(0);
		const alongWater = groundSource([borderTile(straight, { overland: false })]);
		expect(surfaceTonesAt(alongWater, look, BORDER_X, MID_Y, PIXEL_M).border).toBe(0);
		// The band is there all the same: the water is the line.
		expect(
			surfaceTonesAt(alongWater, look, BORDER_X - LINE_M, MID_Y, PIXEL_M).band,
		).toBeGreaterThan(BAND);
	});

	// Regression: whether a line is drawn was told by the nearest sample alone, so a border that met
	// the shore at a slant was drawn in steps: a scrap of land held on another's shore had saw teeth.
	it.each([0.2, 0.4, 0.7])(
		'draws a border as a line of one width to where it meets a shore at %f of a radian',
		(between) => {
			const OUT_CELLS = 12;
			const TURNS = 16;
			let checked = 0;
			let wrong = 0;
			for (let k = 0; k < TURNS; k++) {
				// The shore and the border both run through the tile's middle, this far turned from each other.
				const turn = ((k + 0.3) / TURNS) * Math.PI * 2;
				const off = (angle: number) => (x: number, y: number) =>
					(x - MID_Y) * Math.sin(angle) - (y - MID_Y) * Math.cos(angle);
				const border = off(turn);
				const shoreM = off(turn + between);
				const source = groundSource([borderTile(border, { shoreM })]);
				for (let along = 0; along < OUT_CELLS * CELL_M; along += CELL_M / 4) {
					for (let aside = -LINE_M; aside <= LINE_M; aside += LINE_M / 8) {
						const x = MID_Y + Math.cos(turn) * along + Math.sin(turn) * aside;
						const y = MID_Y + Math.sin(turn) * along - Math.cos(turn) * aside;
						if (shoreM(x, y) < PIXEL_M) continue;
						const drawn = surfaceTonesAt(source, look, x, y, PIXEL_M).border > 0.5;
						checked += 1;
						if (drawn !== Math.abs(aside) < LINE_M / 2 && Math.abs(aside) !== LINE_M / 2)
							wrong += 1;
					}
				}
			}
			expect(checked).toBeGreaterThan(TURNS * 100);
			expect(wrong / checked).toBeLessThan(0.01);
		},
	);

	it('lays nothing on ground no one holds, though the border beside it is drawn', () => {
		const frontier = groundSource([borderTile(straight, { east: 0 })]);
		const beyond = surfaceTonesAt(frontier, look, BORDER_X + LINE_M * 2, MID_Y, PIXEL_M);
		expect(beyond).toMatchObject({ realm: 0, band: 0, border: 0 });
		expect(surfaceTonesAt(frontier, look, BORDER_X + LINE_M / 4, MID_Y, PIXEL_M).border).toBe(1);
		expect(surfaceTonesAt(frontier, look, BORDER_X - LINE_M * 2, MID_Y, PIXEL_M).realm).toBe(1);
	});

	it('gives a realm the color its tile says, whatever its number there', () => {
		const swapped = groundSource([borderTile(straight, { colors: [2, 1] })]);
		expect(surfaceTonesAt(swapped, look, BORDER_X - LINE_M * 2, MID_Y, PIXEL_M).realm).toBe(2);
		expect(surfaceTonesAt(swapped, look, BORDER_X + LINE_M * 2, MID_Y, PIXEL_M).realm).toBe(1);
	});

	it('lays no color for a realm the look has none for, and nothing where a tile says nothing of realms', () => {
		const unknown = groundSource([borderTile(straight, { colors: [7, 2] })]);
		expect(surfaceTonesAt(unknown, look, BORDER_X - LINE_M * 2, MID_Y, PIXEL_M)).toMatchObject({
			realm: 0,
			band: 0,
		});
		const { realms: _, ...bare } = borderTile(straight);
		expect(surfaceTonesAt(groundSource([bare]), look, BORDER_X, MID_Y, PIXEL_M)).toMatchObject({
			realm: 0,
			band: 0,
			border: 0,
		});
	});

	it('lays no color past as many as every backend holds, though a look lists more', () => {
		// The screen holds each realm color as a value of its own, so many and no more: what it
		// cannot draw, nothing draws.
		const most = REALMS.mostColors;
		const many: TerrainLook = {
			...look,
			realm: { ...look.realm, colors: Array.from({ length: most + 1 }, () => 'realm-1') },
		};
		const tonesOf = (color: number) =>
			surfaceTonesAt(
				groundSource([borderTile(straight, { colors: [color, 2] })]),
				many,
				BORDER_X - LINE_M * 2,
				MID_Y,
				PIXEL_M,
			);
		expect(tonesOf(most).realm).toBe(most);
		expect(tonesOf(most).band).toBeGreaterThan(0);
		expect(tonesOf(most + 1)).toMatchObject({ realm: 0, band: 0 });
	});

	it('reads a point between two tiles from the samples they share', () => {
		const east: SurfaceTile = { ...borderTile((x) => x + TILE_M - BORDER_X), ti: 1 };
		const both = groundSource([borderTile(straight), east]);
		// Half a cell either side of where the tiles meet: the border lies far to the west of both.
		for (const x of [TILE_M - CELL_M / 4, TILE_M + CELL_M / 4]) {
			const held = both.realmAt(x, MID_Y);
			expect(held?.holder).toBe(2);
			expect(held?.inside).toBeCloseTo(Math.min(FAR_CELLS, (x - BORDER_X) / CELL_M), 4);
		}
		expect(both.realmAt(TILE_M * 5, MID_Y)).toBeUndefined();
	});
});

/** How much of a band is left this far inside its edge. */
function smoothFall(insideM: number): number {
	const t = Math.min(1, Math.max(0, 1 - insideM / BAND_M));
	return t * t * (3 - 2 * t);
}

describe('a realm in the picture', () => {
	const SIZE = SURFACE_TILE_CELLS;
	const bounds = { minX: 0, minY: 0, maxX: TILE_M, maxY: TILE_M };
	const pixelOf = (pixels: Uint8Array, x: number): number[] => {
		const column = Math.floor((x / TILE_M) * SIZE);
		const k = (Math.floor(SIZE / 2) * SIZE + column) * 4;
		return [pixels[k] ?? 0, pixels[k + 1] ?? 0, pixels[k + 2] ?? 0];
	};
	const toward = (from: Rgb, to: Rgb, amount: number) =>
		from.map((channel, c) => Math.round(channel + ((to[c] ?? 0) - channel) * amount));

	it('paints each realm’s band in its color over the ground, and the border’s line over both', () => {
		// A border along a pixel's middle, so that pixel is all line.
		const borderX = (Math.floor(SIZE * 0.47) + 0.5) * (TILE_M / SIZE);
		const source = groundSource([borderTile((x) => x - borderX)]);
		const pixels = surfaceRaster(source, look, palette, bounds, SIZE, SIZE);
		const pixelM = TILE_M / SIZE;
		const insideM = 3 * pixelM;
		const band = BAND * smoothFall(insideM) + STRIP;
		expect(pixelOf(pixels, borderX - insideM)).toEqual(toward(PAPER, ROSE, band));
		expect(pixelOf(pixels, borderX + insideM)).toEqual(toward(PAPER, AMBER, band));
		const onLine = pixelOf(pixels, borderX);
		const under = toward(PAPER, AMBER, BAND + STRIP);
		const lineCover = Math.min(1, LINE_M / 2 / pixelM + 0.5);
		for (const [c, channel] of onLine.entries()) {
			expect(
				Math.abs(
					channel - (toward(under as unknown as Rgb, BORDER, LINE_OPACITY * lineCover)[c] ?? 0),
				),
			).toBeLessThanOrEqual(12);
		}
		// Deep inside either realm the ground is as it was.
		expect(pixelOf(pixels, borderX - BAND_M * 1.2)).toEqual([...PAPER]);
	});

	it('lays nothing on water: a realm is land', () => {
		const sea = groundSource([borderTile(straight, { inland: -8 })]);
		const pixels = surfaceRaster(sea, look, palette, bounds, SIZE, SIZE);
		expect(pixelOf(pixels, BORDER_X - CELL_M * 2)).toEqual([...WATER]);
		expect(pixelOf(pixels, BORDER_X)).toEqual([...WATER]);
	});
});
