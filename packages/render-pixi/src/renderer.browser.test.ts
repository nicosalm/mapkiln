// What the renderer does around the shader: it draws only when something changes, only the
// tiles the canvas shows, and keeps what it has uploaded when only the colors change.
import {
	type ClimateField,
	type ColorRole,
	type Scene,
	SURFACE_SAMPLES,
	SURFACE_TILE_CELLS,
	type SurfaceItem,
	TEMPERATE,
	type TerrainLook,
} from '@map/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MapRenderer, type ResolvedPalette } from './index';

const CELL_M = 2_000;
const TILE_M = CELL_M * SURFACE_TILE_CELLS;
const CANVAS_PX = 256;
/** Tiles along each side of the test scene. */
const GRID = 3;
const PEAK_M = 3_000;
const LIFT_PER_M = 12;
/** Frames waited for a requested drawing to have happened. */
const SETTLE_FRAMES = 3;
const IDLE_FRAMES = 6;
const CHANNELS = 4;
/** The view shows the middle half of the middle tile, so no other tile reaches the canvas. */
const MIDDLE = (GRID / 2) * TILE_M;
const MIDDLE_TILE = Math.floor(GRID / 2);
const middleOnly = { centerX: MIDDLE, centerY: MIDDLE, pixelsPerMeter: CANVAS_PX / (TILE_M / 2) };
const everything = {
	centerX: MIDDLE,
	centerY: MIDDLE,
	pixelsPerMeter: CANVAS_PX / ((GRID + 1) * TILE_M),
};

const light: ResolvedPalette = {
	paper: '#fdfcfa',
	'land-wet': '#4f9a5c',
	'land-cold': '#b4b4c0',
	'land-cold-wet': '#6e828c',
	'land-hot': '#f0d296',
	'land-hot-wet': '#3ca03c',
	snow: '#ffffff',
	'water-shallow': '#dfe5ea',
	'water-deep': '#8f9aa6',
	coast: '#23262b',
	'relief-shadow': '#2b2e33',
	'relief-light': '#ffffff',
	'relief-tint': '#8f8b84',
	'cover-canopy': '#7f837d',
	'cover-canopy-dry': '#b0a060',
	'cover-canopy-cold': '#3c5a64',
	'cover-canopy-hot': '#288c32',
	'relief-low': '#b9c1c6',
	'relief-low-dry': '#d8c690',
	'relief-low-cold': '#aab4c8',
	'relief-low-hot': '#5aaa6e',
	'sea-ice': '#f0f5fa',
	'relief-edge': '#1b1c1e',
	'realm-1': '#c8566c',
	'realm-2': '#d99a2e',
	'realm-3': '#7a62b9',
	'realm-4': '#2f9189',
	'realm-5': '#4a7fc4',
	'realm-6': '#d2643a',
	'realm-7': '#b3569c',
	'realm-8': '#9a3046',
	border: '#3a2f2a',
};
const dark: ResolvedPalette = { ...light, paper: '#30333a' };
const tone = (color: ColorRole) => ({ color, opacity: 0.5 });
/** A color as the bytes the canvas shows. */
const bytes = (color: string) =>
	[1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));

function look(liftPerM: number): TerrainLook {
	return {
		liftPerM,
		light: { x: 0, y: 0, z: 1 },
		exaggeration: 1,
		hardness: 0,
		shadow: tone('relief-shadow'),
		highlight: tone('relief-light'),
		wet: tone('land-wet'),
		ground: {
			cold: { dry: 'land-cold', wet: 'land-cold-wet' },
			hot: { dry: 'land-hot', wet: 'land-hot-wet' },
			coldAt: 0.1,
			coolAt: 0.3,
			warmAt: 0.7,
			hotAt: 0.9,
		},
		snow: { ...tone('snow'), opacity: 0, below: 0.2, band: 0.1, steepest: 12, shed: 0 },
		ice: { ...tone('sea-ice'), opacity: 0, below: 0.15 },
		tint: { ...tone('relief-tint'), opacity: 0, fullM: PEAK_M },
		canopy: {
			...tone('cover-canopy'),
			dry: 'cover-canopy-dry',
			cold: 'cover-canopy-cold',
			hot: 'cover-canopy-hot',
			grainM: CELL_M,
			relief: 0,
		},
		flat: {
			...tone('relief-low'),
			dry: 'relief-low-dry',
			cold: 'relief-low-cold',
			hot: 'relief-low-hot',
		},
		edge: { ...tone('relief-edge'), widthM: CELL_M },
		water: {
			shallow: 'water-shallow',
			deep: 'water-deep',
			deepAtM: PEAK_M,
			bands: 0,
			wander: 0,
			wanderM: TILE_M,
		},
		coast: { ...tone('coast'), widthM: CELL_M, litShare: 1 },
		grain: { strength: 0, sizeM: TILE_M },
		realm: {
			band: 0.3,
			bandM: CELL_M * 10,
			strip: 0.3,
			stripM: CELL_M * 2,
			line: { ...tone('border'), widthM: CELL_M },
			colors: ['realm-1', 'realm-2'],
		},
	};
}

/** Level land at one height over a whole tile. */
function tile(ti: number, tj: number, heightM: number): SurfaceItem {
	const samples = SURFACE_SAMPLES * SURFACE_SAMPLES;
	return {
		kind: 'surface',
		id: `surface/${ti},${tj}`,
		key: `level ${heightM}`,
		provenance: [],
		ti,
		tj,
		cellM: CELL_M,
		heights: new Float32Array(samples).fill(heightM),
		inland: new Float32Array(samples).fill(2),
		maxHeightM: heightM,
	};
}

function scene(liftPerM: number, heightM: number): Scene {
	const items: SurfaceItem[] = [];
	for (let tj = 0; tj < GRID; tj++) {
		for (let ti = 0; ti < GRID; ti++) items.push(tile(ti, tj, heightM));
	}
	return {
		metersPerMm: 10_000,
		extent: { minX: 0, minY: 0, maxX: GRID * TILE_M, maxY: GRID * TILE_M },
		terrain: look(liftPerM),
		items,
	};
}

function frames(count: number): Promise<void> {
	return new Promise((resolve) => {
		const step = (left: number) =>
			left > 0 ? requestAnimationFrame(() => step(left - 1)) : resolve();
		step(count);
	});
}

type GlCall = 'drawElements' | 'texImage2D' | 'texSubImage2D';
const WATCHED: readonly GlCall[] = ['drawElements', 'texImage2D', 'texSubImage2D'];
const calls: Record<GlCall, number> = { drawElements: 0, texImage2D: 0, texSubImage2D: 0 };
/** Corners named by the draw calls so far: three to a triangle. */
let cornersDrawn = 0;
const originals = new Map<GlCall, unknown>();
const gl = WebGL2RenderingContext.prototype as unknown as Record<
	GlCall,
	(...args: unknown[]) => unknown
>;

let host: HTMLDivElement;
let renderer: MapRenderer;

beforeEach(async () => {
	for (const name of WATCHED) {
		const original = gl[name];
		originals.set(name, original);
		calls[name] = 0;
		gl[name] = function (this: unknown, ...args: unknown[]) {
			calls[name] += 1;
			if (name === 'drawElements') cornersDrawn += Number(args[1]);
			return original.apply(this, args);
		};
	}
	host = document.createElement('div');
	host.style.width = `${CANVAS_PX}px`;
	host.style.height = `${CANVAS_PX}px`;
	document.body.appendChild(host);
	renderer = await MapRenderer.create(host, 0);
});

afterEach(() => {
	renderer.destroy();
	host.remove();
	for (const name of WATCHED) gl[name] = originals.get(name) as (typeof gl)[GlCall];
});

/** Draw calls made by the one drawing that showing this view asks for. */
async function drawsFor(view: typeof middleOnly): Promise<number> {
	await frames(SETTLE_FRAMES);
	const before = calls.drawElements;
	renderer.setView(view);
	await frames(SETTLE_FRAMES);
	return calls.drawElements - before;
}

/** The color at the middle of the canvas, read in the frame it was drawn in. */
function middlePixel(): Promise<number[]> {
	return new Promise((resolve) => {
		requestAnimationFrame(() => {
			const context = renderer.canvas.getContext('webgl2');
			const pixel = new Uint8Array(CHANNELS);
			const { width, height } = renderer.canvas;
			context?.readPixels(width / 2, height / 2, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
			resolve([...pixel]);
		});
	});
}

describe('the map renderer', () => {
	it('draws when something changes and at no other time', async () => {
		renderer.setScene(scene(0, 0), light);
		renderer.setView(everything);
		await frames(SETTLE_FRAMES);
		const drawn = calls.drawElements;
		expect(drawn).toBeGreaterThan(0);
		await frames(IDLE_FRAMES);
		expect(calls.drawElements).toBe(drawn);
		renderer.setView({ ...everything, centerX: MIDDLE + CELL_M });
		await frames(SETTLE_FRAMES);
		expect(calls.drawElements).toBe(drawn * 2);
	});

	it('draws only the tiles the canvas shows', async () => {
		renderer.setScene(scene(0, 0), light);
		expect(await drawsFor(everything)).toBe(GRID * GRID);
		expect(await drawsFor(middleOnly)).toBe(1);
	});

	it('still draws ground south of the canvas that is lifted onto it', async () => {
		renderer.setScene(scene(LIFT_PER_M, PEAK_M), light);
		// The tile south of the middle one stands tall enough to reach the canvas from below.
		expect(PEAK_M * LIFT_PER_M).toBeGreaterThan(TILE_M / 4 + CELL_M);
		expect(await drawsFor(middleOnly)).toBe(2);
	});

	it('draws level ground through few corners and rough ground through every one', async () => {
		const everyCorner = SURFACE_TILE_CELLS * SURFACE_TILE_CELLS * 2 * 3;
		const cornersFor = async (drawnScene: Scene) => {
			renderer.setScene(drawnScene, light);
			renderer.setView(middleOnly);
			await frames(SETTLE_FRAMES);
			const before = cornersDrawn;
			renderer.setView({ ...middleOnly, centerX: MIDDLE + CELL_M });
			await frames(SETTLE_FRAMES);
			return cornersDrawn - before;
		};
		expect(await cornersFor(scene(LIFT_PER_M, 0))).toBeLessThan(everyCorner / 20);
		const rough = scene(LIFT_PER_M, 0);
		for (const item of rough.items) {
			item.key = 'rough';
			item.heights.forEach((_, k) => {
				// A checkerboard: no line through it is level, east or south.
				const odd = ((k % SURFACE_SAMPLES) + Math.floor(k / SURFACE_SAMPLES)) % 2;
				item.heights[k] = odd * PEAK_M;
			});
			item.maxHeightM = PEAK_M;
		}
		// The middle tile and the tall ground south of it are in view: both keep every corner.
		expect(await cornersFor(rough)).toBe(everyCorner * 2);
	});

	it('takes another palette without uploading a tile again', async () => {
		const land = scene(0, 0);
		renderer.setScene(land, light);
		renderer.setView(middleOnly);
		const lit = await middlePixel();
		const uploads = calls.texImage2D + calls.texSubImage2D;
		renderer.setScene(land, dark);
		const dimmed = await middlePixel();
		expect(calls.texImage2D + calls.texSubImage2D).toBe(uploads);
		expect(lit.slice(0, 3)).toEqual([0xfd, 0xfc, 0xfa]);
		expect(dimmed.slice(0, 3)).toEqual([0x30, 0x33, 0x3a]);
	});

	it('gives a realm another palette’s color without uploading a tile again', async () => {
		const land = scene(0, 0);
		const samples = SURFACE_SAMPLES * SURFACE_SAMPLES;
		// The middle tile is one realm's, at its very edge all over: its band lies at its strongest.
		const held = land.items.map((item) =>
			item.ti === MIDDLE_TILE && item.tj === MIDDLE_TILE
				? {
						...item,
						key: 'held',
						realms: {
							holders: new Uint8Array(samples).fill(1),
							colors: Uint8Array.of(1),
							edges: new Float32Array(samples),
							overland: new Uint8Array(samples),
						},
					}
				: item,
		);
		const { band, strip } = land.terrain.realm;
		const banded = (palette: ResolvedPalette) => {
			const ground = bytes(palette.paper);
			return bytes(palette['realm-1']).map((channel, k) =>
				Math.round((ground[k] ?? 0) + (channel - (ground[k] ?? 0)) * (band + strip)),
			);
		};
		const near = (pixel: number[], expected: number[]) =>
			pixel.slice(0, 3).forEach((channel, k) => {
				expect(Math.abs(channel - (expected[k] ?? 0))).toBeLessThanOrEqual(1);
			});
		renderer.setScene({ ...land, items: held }, light);
		renderer.setView(middleOnly);
		near(await middlePixel(), banded(light));
		const uploads = calls.texImage2D + calls.texSubImage2D;
		const recolored: ResolvedPalette = { ...light, 'realm-1': light['realm-4'] };
		renderer.setScene({ ...land, items: held }, recolored);
		near(await middlePixel(), banded(recolored));
		expect(banded(recolored)).not.toEqual(banded(light));
		expect(calls.texImage2D + calls.texSubImage2D).toBe(uploads);
	});

	describe('with rain on the land', () => {
		/** The same wetness over every tile. */
		const rain = (wetness: number, key: string): ClimateField => ({
			cellM: TILE_M,
			originI: 0,
			originJ: 0,
			width: GRID,
			height: GRID,
			wetness: new Float32Array(GRID * GRID).fill(wetness),
			warmth: new Float32Array(GRID * GRID).fill(TEMPERATE),
			coolingPerM: 0,
			key,
		});
		const halfway = (from: string, to: string) =>
			bytes(from).map((channel, k) => Math.round((channel + (bytes(to)[k] ?? 0)) / 2));

		it('tones soaked land by the look’s wet tone, and leaves parched land as paper', async () => {
			renderer.setView(middleOnly);
			renderer.setScene({ ...scene(0, 0), climate: rain(1, 'soaked') }, light);
			const soaked = await middlePixel();
			const wet = halfway(light.paper, light['land-wet']);
			soaked.slice(0, 3).forEach((channel, k) => {
				expect(Math.abs(channel - (wet[k] ?? 0))).toBeLessThanOrEqual(1);
			});
			renderer.setScene({ ...scene(0, 0), climate: rain(0, 'parched') }, light);
			expect((await middlePixel()).slice(0, 3)).toEqual(bytes(light.paper));
		});

		it('takes other rain with one upload, and no tile again', async () => {
			const land = scene(0, 0);
			renderer.setScene({ ...land, climate: rain(1, 'soaked') }, light);
			renderer.setView(middleOnly);
			await middlePixel();
			const uploads = calls.texImage2D + calls.texSubImage2D;
			renderer.setScene({ ...land, climate: rain(0, 'parched') }, light);
			await middlePixel();
			expect(calls.texImage2D + calls.texSubImage2D).toBe(uploads + 1);
			// The same rain again is the same texture.
			renderer.setScene({ ...land, climate: rain(0, 'parched') }, light);
			await middlePixel();
			expect(calls.texImage2D + calls.texSubImage2D).toBe(uploads + 1);
		});

		it('takes another style’s look and colors without uploading anything', async () => {
			const land = { ...scene(0, 0), climate: rain(1, 'soaked') };
			renderer.setScene(land, light);
			renderer.setView(middleOnly);
			await middlePixel();
			const uploads = calls.texImage2D + calls.texSubImage2D;
			const full = {
				...land,
				terrain: { ...land.terrain, wet: { ...land.terrain.wet, opacity: 1 } },
			};
			const colored: ResolvedPalette = { ...light, 'land-wet': '#2f6f8f' };
			renderer.setScene(full, colored);
			expect((await middlePixel()).slice(0, 3)).toEqual(bytes(colored['land-wet']));
			expect(calls.texImage2D + calls.texSubImage2D).toBe(uploads);
		});
	});
});
