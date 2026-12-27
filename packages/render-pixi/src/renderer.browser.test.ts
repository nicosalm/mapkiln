// What the renderer does around the shader: it draws only when something changes, only the
// tiles the canvas shows, and keeps what it has uploaded when only the colors change.
import { PICTURE, type PieceArt } from '@map/pieces';
import {
	type ClimateField,
	type ColorRole,
	type LabelItem,
	type LineItem,
	type LineRun,
	type MarkItem,
	type PieceItem,
	REALMS,
	type Scene,
	type SeaField,
	SURFACE_SAMPLES,
	SURFACE_TILE_CELLS,
	type SurfaceItem,
	TEMPERATE,
	type TerrainLook,
} from '@map/scene';
import { Face } from '@map/text';
import regularUrl from '@map/text/fonts/KilnSans-Regular.ttf?url';
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	type MockInstance,
	vi,
} from 'vitest';
import { MapRenderer, type OverlayStyle, type ResolvedPalette } from './index';
import { FIELD_EM_PX, FIELD_SPREAD_PX } from './labels';
import { PARTS_ACROSS } from './parts';

const CELL_M = 2_000;
const TILE_M = CELL_M * SURFACE_TILE_CELLS;
const CANVAS_PX = 256;
/** Tiles along each side of the test scene. */
const GRID = 3;
const PEAK_M = 3_000;
const LIFT_PER_M = 12;
/** Frames waited for a requested drawing to have happened. */
const SETTLE_FRAMES = 3;
/** Long enough for many frames of the page. */
const REST_MS = 200;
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
	'water-shallow-cold': '#dfe5ea',
	'water-shallow-hot': '#dfe5ea',
	'water-deep': '#8f9aa6',
	coast: '#23262b',
	'relief-shadow': '#2b2e33',
	'relief-light': '#ffffff',
	'relief-tint': '#8f8b84',
	'relief-tint-cold': '#8f8b84',
	'relief-tint-hot': '#8f8b84',
	'cover-canopy': '#7f837d',
	'cover-canopy-dry': '#b0a060',
	'cover-canopy-cold': '#3c5a64',
	'cover-canopy-hot': '#288c32',
	'field-leaf': '#4c9a3c',
	'field-grain': '#e6c040',
	'field-plowed': '#8a5030',
	'field-hedge': '#203018',
	sand: '#f0c878',
	'sand-cold': '#f0c878',
	'sand-hot': '#f0c878',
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
	symbol: '#23262b',
	'symbol-halo': '#fdf6e3',
	'water-ink': '#3c5566',
	'river-ink': '#3c5566',
	'area-ink': '#4a4e55',
	'paint-warm': '#c27038',
	'paint-cool': '#5c8078',
	'piece-light': '#ece5d6',
	'piece-dark': '#34363d',
};
const dark: ResolvedPalette = { ...light, paper: '#30333a' };
const overlayStyle: OverlayStyle = {
	trailColor: 0,
	trailAlpha: 1,
	bandAlpha: 1,
	measureColor: 0,
	measureWidthPx: 1,
	measureTickPx: 1,
	markAlpha: 1,
	snapColor: 0x00ff00,
	snapWidthPx: 4,
};
/** The outline of what is selected, in a color nothing in the scene is drawn in. */
const SELECTED = { color: 0x00ff00, alpha: 1, widthPx: 8 };
/** A selected thing's outline run level across the canvas's middle, through what stands there. */
const throughMiddle = (halfM: number) => ({
	rings: [],
	lines: [Float64Array.from([MIDDLE - halfM, MIDDLE, MIDDLE + halfM, MIDDLE])],
	...SELECTED,
});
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
		snow: { ...tone('snow'), opacity: 0, below: 0.2, band: 0.1, steepest: 12, shed: 0, onTrees: 0 },
		ice: { ...tone('sea-ice'), opacity: 0, below: 0.15 },
		tint: {
			...tone('relief-tint'),
			cold: 'relief-tint-cold',
			hot: 'relief-tint-hot',
			opacity: 0,
			fullM: PEAK_M,
			steepest: 1,
			onSteep: 0,
		},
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
		fields: {
			leaf: 'field-leaf',
			grain: 'field-grain',
			plowed: 'field-plowed',
			hedge: 'field-hedge',
			opacity: 0.8,
			coldCast: 0.5,
			hotCast: 0.3,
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
		edge: { ...tone('relief-edge'), widthM: CELL_M },
		water: {
			shallow: 'water-shallow',
			cold: 'water-shallow-cold',
			hot: 'water-shallow-hot',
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

/**
 * The colors at places given in canvas pixels east and south of the canvas's middle, all read
 * in the frame they were drawn in: the canvas keeps no drawing past its frame.
 */
function pixelsFromMiddle(...places: [eastPx: number, southPx: number][]): Promise<number[][]> {
	return new Promise((resolve) => {
		requestAnimationFrame(() => {
			const context = renderer.canvas.getContext('webgl2');
			const { width, height } = renderer.canvas;
			const scale = width / CANVAS_PX;
			resolve(
				places.map(([eastPx, southPx]) => {
					const pixel = new Uint8Array(CHANNELS);
					// The canvas is read from its bottom row up.
					const x = Math.round(width / 2 + eastPx * scale);
					const y = Math.round(height / 2 - southPx * scale);
					context?.readPixels(x, y, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
					return [...pixel].slice(0, 3);
				}),
			);
		});
	});
}

/** Every color on the canvas, read in the frame it was drawn in, row by row from its bottom left. */
function wholeCanvas(): Promise<{ width: number; height: number; pixels: Uint8Array }> {
	return new Promise((resolve) => {
		requestAnimationFrame(() => {
			const context = renderer.canvas.getContext('webgl2');
			const { width, height } = renderer.canvas;
			const pixels = new Uint8Array(width * height * CHANNELS);
			context?.readPixels(0, 0, width, height, context.RGBA, context.UNSIGNED_BYTE, pixels);
			resolve({ width, height, pixels });
		});
	});
}

describe('pieces', () => {
	const SIDE_M = TILE_M / 16;
	const FAR_PX = SIDE_M * 2 * middleOnly.pixelsPerMeter;
	const plane = (value: number) => new Uint8Array(PICTURE.sidePx ** 2).fill(value);
	/** A piece that fills its picture and faces whoever looks: one color all over, and no shadow. */
	const slab: PieceArt = {
		cover: plane(255),
		east: plane(128),
		up: plane(128),
		open: plane(255),
		near: plane(128),
		part: plane(0),
		silhouette: new Uint8Array(64 ** 2),
	};
	const day = { sun: '#ffffff', sky: '#ffffff', stain: { color: '#ffffff', share: 0 } };
	const pieceStyle = {
		material: 'glaze',
		ink: 'symbol' as const,
		lit: { light: day, dark: { ...day, sun: '#404040', sky: '#404040' } },
	};
	const piece = (parts: Partial<PieceItem> = {}): PieceItem => ({
		id: 'piece/host',
		provenance: ['host'],
		key: 'host',
		x: MIDDLE,
		y: MIDDLE,
		heightM: 0,
		aside: { x: 0, y: 0 },
		shape: 'pawn',
		look: 'carved',
		color: 'realm-5',
		sizeM: SIDE_M,
		...parts,
	});
	const withPieces = (pieces: PieceItem[], of = scene(0, 0)): Scene => ({
		...of,
		pieceStyle,
		pieces,
	});

	beforeEach(() => renderer.setPieceArt({ keys: ['carved/pawn'], get: () => slab }));

	it('are drawn as each scene has them: where they stand, in its scheme’s light, and nowhere else', async () => {
		const own = [piece()];
		renderer.setScene(withPieces(own), light);
		renderer.setView(middleOnly);
		const [here, aside] = await pixelsFromMiddle([0, 0], [FAR_PX, 0]);
		expect(here).not.toEqual(aside);
		// The very same pieces in a scene of another scheme, then moved, then gone.
		renderer.setScene(withPieces(own), light, 'dark');
		const [byNight] = await pixelsFromMiddle([0, 0]);
		expect(byNight).not.toEqual(here);
		const moved = piece({ key: 'moved', x: MIDDLE + SIDE_M * 2 });
		renderer.setScene(withPieces([moved]), light);
		expect(await pixelsFromMiddle([0, 0], [FAR_PX, 0])).toEqual([aside, here]);
		renderer.setScene(withPieces([]), light);
		expect(await pixelsFromMiddle([0, 0], [FAR_PX, 0])).toEqual([aside, aside]);
	});

	it('cost no drawing where the view is far from them, and are drawn once it is back', async () => {
		const away = { ...middleOnly, centerX: MIDDLE + TILE_M };
		const views = [middleOnly, away, middleOnly, everything, away];
		const drawsIn = async (pieces: PieceItem[]) => {
			renderer.setScene(withPieces(pieces), light);
			const draws: number[] = [];
			for (const view of views) draws.push(await drawsFor(view));
			return draws;
		};
		const bare = await drawsIn([]);
		const more = (await drawsIn([piece()])).map((draws, i) => draws - (bare[i] ?? 0));
		expect(more.map((draws) => draws > 0)).toEqual([true, false, true, true, false]);
	});

	it('are cut off where a sheet’s frame cuts the map', async () => {
		const { extent } = scene(0, 0);
		const cut = { ...extent, maxX: MIDDLE - SIDE_M };
		const sheet = { bounds: extent, cut, marks: [], labels: [] };
		const [bare, framed] = [
			{ ...withPieces([]), sheet },
			{ ...withPieces([piece()]), sheet },
		];
		renderer.setScene(bare, light);
		renderer.setView(middleOnly);
		const [outside] = await pixelsFromMiddle([0, 0]);
		renderer.setScene(framed, light);
		expect(await pixelsFromMiddle([0, 0])).toEqual([outside]);
		renderer.setScene(withPieces([piece()]), light);
		expect(await pixelsFromMiddle([0, 0])).not.toEqual([outside]);
	});

	it('are drawn in a hand, however far from it they stand', async () => {
		const far = piece({ x: MIDDLE + TILE_M });
		renderer.setScene(withPieces([far]), light);
		renderer.setView(middleOnly);
		const [ground] = await pixelsFromMiddle([0, 0]);
		renderer.setHeldPieces([{ item: far, x: MIDDLE, y: MIDDLE, lift: 0 }]);
		const [held] = await pixelsFromMiddle([0, 0]);
		expect(held).not.toEqual(ground);
		renderer.setHeldPieces([]);
		expect(await pixelsFromMiddle([0, 0])).toEqual([ground]);
	});

	it('stay on their ground when the world’s edges move and nothing else does', async () => {
		const own = [piece()];
		renderer.setScene(withPieces(own), light);
		renderer.setView(middleOnly);
		const before = await pixelsFromMiddle([0, 0], [FAR_PX, 0]);
		const { extent } = scene(0, 0);
		const wider = { ...scene(0, 0), extent: { ...extent, maxX: extent.maxX + TILE_M } };
		renderer.setScene(withPieces(own, wider), light);
		expect(await pixelsFromMiddle([0, 0], [FAR_PX, 0])).toEqual(before);
	});
});

describe('marks over the surface', () => {
	/** A mark as wide as an eighth of the view: a plate of paper under a dot of ink. */
	const DOT_M = TILE_M / 32;
	const PLATE_M = DOT_M * 2;
	const pxOf = (meters: number) => meters * middleOnly.pixelsPerMeter;
	const dot = (parts: Partial<MarkItem> = {}): MarkItem => ({
		id: 'point/holt',
		provenance: ['holt'],
		key: 'dot',
		x: MIDDLE,
		y: MIDDLE,
		heightM: 0,
		shapes: [
			{ kind: 'disc', radiusM: PLATE_M, color: 'symbol-halo' },
			{ kind: 'disc', radiusM: DOT_M, color: 'symbol' },
		],
		...parts,
	});
	const rgb = (pixel: number[]) => pixel.slice(0, 3);

	it('are drawn over the land, their shapes one over another', async () => {
		renderer.setScene({ ...scene(0, 0), marks: [dot()] }, light);
		renderer.setView(middleOnly);
		const [ink, plate, land] = await pixelsFromMiddle(
			[0, 0],
			[pxOf((DOT_M + PLATE_M) / 2), 0],
			[pxOf(PLATE_M * 2), 0],
		);
		expect(ink).toEqual(bytes(light.symbol));
		expect(plate).toEqual(bytes(light['symbol-halo']));
		expect(land).toEqual(bytes(light.paper));
	});

	it('are drawn where the ground they stand on is drawn: up the page by its height', async () => {
		// Level ground at a height: everything on it is drawn up the page by the same amount.
		const liftedBy = PEAK_M * LIFT_PER_M;
		const high = {
			...scene(LIFT_PER_M, PEAK_M),
			marks: [dot({ y: MIDDLE + liftedBy, heightM: PEAK_M })],
		};
		renderer.setScene(high, light);
		renderer.setView(middleOnly);
		expect(rgb(await middlePixel())).toEqual(bytes(light.symbol));
		// Taken for standing at sea level, the same mark is drawn where it stands: off the middle.
		renderer.setScene({ ...high, marks: [dot({ key: 'low', y: MIDDLE + liftedBy })] }, light);
		expect(rgb(await middlePixel())).not.toEqual(bytes(light.symbol));
	});

	it('stand whole on the outline of what is selected, which shows past them', async () => {
		renderer.setScene({ ...scene(0, 0), marks: [dot()] }, light);
		renderer.setView(middleOnly);
		renderer.setOverlay({ outlines: [throughMiddle(PLATE_M * 4)] }, overlayStyle);
		const [ink, plate, outline] = await pixelsFromMiddle(
			[0, 0],
			[pxOf((DOT_M + PLATE_M) / 2), 0],
			[pxOf(PLATE_M * 3), 0],
		);
		expect(ink).toEqual(bytes(light.symbol));
		expect(plate).toEqual(bytes(light['symbol-halo']));
		expect(outline).toEqual(bytes('#00ff00'));
	});

	it('draw a ring as a ring, and a polygon filled', async () => {
		const ring = dot({
			key: 'ring',
			shapes: [{ kind: 'ring', radiusM: PLATE_M, widthM: DOT_M, color: 'symbol' }],
		});
		renderer.setScene({ ...scene(0, 0), marks: [ring] }, light);
		renderer.setView(middleOnly);
		const [hole, line] = await pixelsFromMiddle([0, 0], [pxOf(PLATE_M), 0]);
		expect(hole).toEqual(bytes(light.paper));
		expect(line).toEqual(bytes(light.symbol));
		const triangle = dot({
			key: 'triangle',
			shapes: [
				{
					kind: 'polygon',
					points: [0, -PLATE_M, PLATE_M, PLATE_M, -PLATE_M, PLATE_M],
					color: 'symbol',
				},
			],
		});
		renderer.setScene({ ...scene(0, 0), marks: [triangle] }, light);
		// Beside its point the triangle is narrow: the land shows.
		const [filled, beside] = await pixelsFromMiddle(
			[0, 0],
			[pxOf(PLATE_M * 0.8), -pxOf(PLATE_M * 0.8)],
		);
		expect(filled).toEqual(bytes(light.symbol));
		expect(beside).toEqual(bytes(light.paper));
	});

	it('fill a polygon that turns inward only where it lies: the land shows between a star’s points', async () => {
		const STAR_POINTS = 5;
		const INNER_OF_TIP = 0.4;
		// One point up, its tips at the plate's edge; y runs down the page.
		const corners = Array.from({ length: STAR_POINTS * 2 }, (_, corner) => {
			const turn = (corner / (STAR_POINTS * 2) - 1 / 4) * Math.PI * 2;
			const out = corner % 2 === 0 ? PLATE_M : PLATE_M * INNER_OF_TIP;
			return [Math.cos(turn) * out, Math.sin(turn) * out];
		});
		const star = dot({
			key: 'star',
			shapes: [{ kind: 'polygon', points: corners.flat(), color: 'symbol' }],
		});
		renderer.setScene({ ...scene(0, 0), marks: [star] }, light);
		renderer.setView(middleOnly);
		// Straight up lies a point of the star; straight down, and up to the right, a gap between two.
		const [middle, point, below, beside] = await pixelsFromMiddle(
			[0, 0],
			[0, -pxOf(PLATE_M * 0.5)],
			[0, pxOf(PLATE_M * 0.7)],
			[pxOf(PLATE_M * 0.4), -pxOf(PLATE_M * 0.6)],
		);
		expect(middle).toEqual(bytes(light.symbol));
		expect(point).toEqual(bytes(light.symbol));
		expect(below).toEqual(bytes(light.paper));
		expect(beside).toEqual(bytes(light.paper));
	});

	it('take another palette’s colors without uploading a tile again, and go with their scene', async () => {
		const land = { ...scene(0, 0), marks: [dot()] };
		renderer.setScene(land, light);
		renderer.setView(middleOnly);
		await middlePixel();
		const uploads = calls.texImage2D + calls.texSubImage2D;
		const inked: ResolvedPalette = { ...light, symbol: '#aa3311' };
		renderer.setScene(land, inked);
		expect(rgb(await middlePixel())).toEqual(bytes(inked.symbol));
		expect(calls.texImage2D + calls.texSubImage2D).toBe(uploads);
		renderer.setScene(scene(0, 0), inked);
		expect(rgb(await middlePixel())).toEqual(bytes(inked.paper));
	});

	it('shows a mark not yet on the map, fainter, with a ring where it would hold on', async () => {
		renderer.setScene(scene(0, 0), light);
		renderer.setView(middleOnly);
		const { shapes } = dot();
		const ghost = { x: MIDDLE, y: MIDDLE, shapes };
		renderer.setOverlay({ marks: [ghost] }, overlayStyle);
		expect(rgb(await middlePixel())).toEqual(bytes(light.symbol));
		renderer.setOverlay({ marks: [ghost] }, { ...overlayStyle, markAlpha: 0.5 });
		const faint = rgb(await middlePixel());
		const halfway = bytes(light.symbol).map((channel, k) =>
			Math.round((channel + (bytes(light.paper)[k] ?? 0)) / 2),
		);
		faint.forEach((channel, k) => {
			expect(Math.abs(channel - (halfway[k] ?? 0))).toBeLessThanOrEqual(2);
		});
		const snapRadiusM = PLATE_M * 2;
		renderer.setOverlay({ marks: [{ ...ghost, snapRadiusM }] }, overlayStyle);
		expect(await pixelsFromMiddle([pxOf(snapRadiusM), 0])).toEqual([[0, 255, 0]]);
		renderer.setOverlay({}, overlayStyle);
		expect(rgb(await middlePixel())).toEqual(bytes(light.paper));
	});

	it('lie each over the marks listed before it, though two that overlap are drawn in different parts of the map', async () => {
		// A plate of ink and a plate of paper, either side of the line between two parts of the
		// map, each reaching over it: the view's middle lies on that line.
		const partM = (GRID * TILE_M) / PARTS_ACROSS;
		expect(MIDDLE % partM).toBe(0);
		const plate = (id: string, x: number, color: 'symbol' | 'symbol-halo'): MarkItem =>
			dot({
				id: `point/${id}`,
				provenance: [id],
				x,
				shapes: [{ kind: 'disc', radiusM: PLATE_M, color }],
			});
		const ink = plate('west', MIDDLE - PLATE_M / 4, 'symbol');
		const paper = plate('east', MIDDLE + PLATE_M / 4, 'symbol-halo');
		renderer.setScene({ ...scene(0, 0), marks: [ink, paper] }, light);
		renderer.setView(middleOnly);
		expect(rgb(await middlePixel())).toEqual(bytes(light['symbol-halo']));
		renderer.setScene({ ...scene(0, 0), marks: [paper, ink] }, light);
		expect(rgb(await middlePixel())).toEqual(bytes(light.symbol));
	});

	it('are drawn in parts of the map: a mark that is another redraws its part and no other', async () => {
		const west = dot({ id: 'point/west', provenance: ['west'], x: TILE_M / 4 });
		const east = (key = 'dot') =>
			dot({ id: 'point/east', provenance: ['east'], key, x: GRID * TILE_M - TILE_M / 4 });
		renderer.setScene({ ...scene(0, 0), marks: [west, east()] }, light);
		const first = renderer.partsPainted.marks;
		expect(first).toBe(2);
		renderer.setScene({ ...scene(0, 0), marks: [west, east()] }, light);
		expect(renderer.partsPainted.marks).toBe(first);
		renderer.setScene({ ...scene(0, 0), marks: [west, east('moved')] }, light);
		expect(renderer.partsPainted.marks).toBe(first + 1);
		// Another palette's ink is every part's: both are drawn again.
		renderer.setScene(
			{ ...scene(0, 0), marks: [west, east('moved')] },
			{ ...light, symbol: '#aa3311' },
		);
		expect(renderer.partsPainted.marks).toBe(first + 3);
	});

	it('rings what is on the map and would be held on to: a ring alone, round nothing of its own', async () => {
		renderer.setScene(scene(0, 0), light);
		renderer.setView(middleOnly);
		const radiusM = PLATE_M * 2;
		renderer.setOverlay({ snaps: [{ x: MIDDLE, y: MIDDLE, radiusM }] }, overlayStyle);
		// The ring's line, and the land inside it left as it was.
		expect(await pixelsFromMiddle([pxOf(radiusM), 0], [0, pxOf(radiusM)], [0, 0])).toEqual([
			[0, 255, 0],
			[0, 255, 0],
			bytes(light.paper),
		]);
		renderer.setOverlay({}, overlayStyle);
		expect(await pixelsFromMiddle([pxOf(radiusM), 0])).toEqual([bytes(light.paper)]);
	});
});

describe('labels over the surface', () => {
	/** The label's em: its capital I's stem is about twenty pixels wide at `middleOnly`. */
	const EM_M = 30_000;
	const HALO_M = 1_000;
	const pxOf = (meters: number) => meters * middleOnly.pixelsPerMeter;
	let face: Face;
	let stemHalfPx = 0;

	beforeAll(async () => {
		face = new Face('kiln-sans-regular', await (await fetch(regularUrl)).arrayBuffer());
		const box = face.box(face.glyphOf('I'.codePointAt(0) ?? 0));
		stemHalfPx = pxOf(((box.maxX - box.minX) / 2) * (EM_M / face.unitsPerEm));
	});

	/** A capital I whose stem stands on the label's point, its middle level with the point. */
	function label(parts: Partial<LabelItem> = {}, emM = EM_M): LabelItem {
		const glyph = face.glyphOf('I'.codePointAt(0) ?? 0);
		const box = face.box(glyph);
		const scale = emM / face.unitsPerEm;
		const startX = -((box.minX + box.maxX) / 2) * scale;
		const baseline = (face.capHeight / 2) * scale;
		return {
			id: 'label/holt',
			provenance: ['holt'],
			key: `I ${emM}`,
			text: 'I',
			x: MIDDLE,
			y: MIDDLE,
			heightM: 0,
			face: 'kiln-sans-regular',
			emM,
			color: 'symbol',
			halo: { color: 'symbol-halo', widthM: HALO_M * (emM / EM_M) },
			glyphs: Float64Array.from([glyph, startX, baseline, 1, 0]),
			bounds: { minX: -emM, minY: -emM, maxX: emM, maxY: emM },
			...parts,
		};
	}

	/** How many pixels of a block about the canvas's middle differ from a color, read in their frame. */
	function differing(color: string, halfPx: number): Promise<number> {
		return new Promise((resolve) => {
			requestAnimationFrame(() => {
				const context = renderer.canvas.getContext('webgl2');
				const { width, height } = renderer.canvas;
				const side = Math.round(2 * halfPx * (width / CANVAS_PX));
				const block = new Uint8Array(side * side * CHANNELS);
				context?.readPixels(
					Math.round(width / 2 - side / 2),
					Math.round(height / 2 - side / 2),
					side,
					side,
					context.RGBA,
					context.UNSIGNED_BYTE,
					block,
				);
				const [r, g, b] = bytes(color);
				let count = 0;
				for (let k = 0; k < block.length; k += CHANNELS) {
					if (block[k] !== r || block[k + 1] !== g || block[k + 2] !== b) count += 1;
				}
				resolve(count);
			});
		});
	}

	beforeEach(() => renderer.setFaces(new Map([['kiln-sans-regular', face]])));

	it('are drawn over the land: ink in the glyphs, the halo round them, and nothing past it', async () => {
		renderer.setScene({ ...scene(0, 0), labels: [label()] }, light);
		renderer.setView(middleOnly);
		const halo = pxOf(HALO_M);
		const [ink, round, land] = await pixelsFromMiddle(
			[0, 0],
			[stemHalfPx + halo / 2, 0],
			[stemHalfPx + halo * 2, 0],
		);
		expect(ink).toEqual(bytes(light.symbol));
		expect(round).toEqual(bytes(light['symbol-halo']));
		expect(land).toEqual(bytes(light.paper));
	});

	it('of pieces lie whole over those behind them, where the map’s own names keep all their letters', async () => {
		const halo = pxOf(HALO_M);
		// Beside the first by a stem's width: its halo then reaches over the first one's letter.
		const beside = { id: 'label/front', provenance: ['front'], key: 'front' };
		const names = [
			label(),
			label({ ...beside, x: MIDDLE + (2 * stemHalfPx) / middleOnly.pixelsPerMeter }),
		];
		const over: [number, number] = [stemHalfPx - halo / 2, 0];
		renderer.setScene({ ...scene(0, 0), labels: names }, light);
		renderer.setView(middleOnly);
		expect(await pixelsFromMiddle(over)).toEqual([bytes(light.symbol)]);
		const pieces = names.map(
			(name): PieceItem => ({
				id: `piece/${name.provenance[0]}`,
				provenance: name.provenance,
				key: name.key,
				x: name.x,
				y: name.y,
				heightM: 0,
				aside: { x: 0, y: 0 },
				shape: 'pawn',
				look: 'carved',
				color: 'piece-light',
				sizeM: EM_M,
				label: name,
			}),
		);
		renderer.setScene({ ...scene(0, 0), pieces }, light);
		const [covered, behind, front] = await pixelsFromMiddle(over, [0, 0], [2 * stemHalfPx, 0]);
		expect(covered).toEqual(bytes(light['symbol-halo']));
		expect([behind, front]).toEqual([bytes(light.symbol), bytes(light.symbol)]);
	});

	// Regression: a halo wider than a glyph's field reaches filled the glyph's whole square, so
	// a small name, or one set smaller by hand, stood in boxes of its halo's color.
	it('end a halo wider than a glyph’s field reaches before the glyph’s square does: no box round it', async () => {
		const reachM = (FIELD_SPREAD_PX / FIELD_EM_PX) * EM_M;
		renderer.setScene(
			{
				...scene(0, 0),
				labels: [label({ halo: { color: 'symbol-halo', widthM: reachM * 2 } })],
			},
			light,
		);
		renderer.setView(middleOnly);
		const capHalfPx = pxOf(((face.capHeight / 2) * EM_M) / face.unitsPerEm);
		// Toward a corner of the glyph's square, past its ink both ways: farther than the field reaches.
		const CORNER = 0.9;
		const [corner, round] = await pixelsFromMiddle(
			[stemHalfPx + pxOf(reachM) * CORNER, -(capHalfPx + pxOf(reachM) * CORNER)],
			[stemHalfPx + pxOf(reachM) / 2, 0],
		);
		expect(corner).toEqual(bytes(light.paper));
		expect(round).toEqual(bytes(light['symbol-halo']));
	});

	it('stay whole over the outline of what is selected, which shows past them', async () => {
		renderer.setScene({ ...scene(0, 0), labels: [label()] }, light);
		renderer.setView(middleOnly);
		renderer.setOverlay({ outlines: [throughMiddle(EM_M * 2)] }, overlayStyle);
		const halo = pxOf(HALO_M);
		const [ink, round, outline] = await pixelsFromMiddle(
			[0, 0],
			[stemHalfPx + halo / 2, 0],
			[stemHalfPx + halo * 2, 0],
		);
		expect(ink).toEqual(bytes(light.symbol));
		expect(round).toEqual(bytes(light['symbol-halo']));
		expect(outline).toEqual(bytes('#00ff00'));
	});

	it('turn each glyph the way its baseline runs: a capital laid up the page lies across it', async () => {
		const glyph = face.glyphOf('I'.codePointAt(0) ?? 0);
		const box = face.box(glyph);
		const scale = EM_M / face.unitsPerEm;
		// Read upward, the stem's middle on the label's point: along the baseline is up the page,
		// and down from it is to the right.
		const turned = label({
			key: 'I upward',
			glyphs: Float64Array.from([
				glyph,
				(face.capHeight / 2) * scale,
				((box.minX + box.maxX) / 2) * scale,
				0,
				-1,
			]),
		});
		renderer.setScene({ ...scene(0, 0), labels: [turned] }, light);
		renderer.setView(middleOnly);
		const capPx = pxOf(face.capHeight * scale);
		const halo = pxOf(HALO_M);
		const [middle, across, beside] = await pixelsFromMiddle(
			[0, 0],
			[capPx / 3, 0],
			[0, stemHalfPx + halo * 2],
		);
		expect(middle).toEqual(bytes(light.symbol));
		expect(across).toEqual(bytes(light.symbol));
		expect(beside).toEqual(bytes(light.paper));
	});

	it('are drawn over the marks', async () => {
		const plate: MarkItem = {
			id: 'point/holt',
			provenance: ['holt'],
			key: 'plate',
			x: MIDDLE,
			y: MIDDLE,
			heightM: 0,
			shapes: [{ kind: 'disc', radiusM: EM_M, color: 'border' }],
		};
		renderer.setScene({ ...scene(0, 0), marks: [plate], labels: [label()] }, light);
		renderer.setView(middleOnly);
		const [ink] = await pixelsFromMiddle([0, 0]);
		expect(ink).toEqual(bytes(light.symbol));
	});

	it('are drawn where the ground they stand on is drawn: up the page by its height', async () => {
		const liftedBy = PEAK_M * LIFT_PER_M;
		const high = {
			...scene(LIFT_PER_M, PEAK_M),
			labels: [label({ y: MIDDLE + liftedBy, heightM: PEAK_M })],
		};
		renderer.setScene(high, light);
		renderer.setView(middleOnly);
		const [ink] = await pixelsFromMiddle([0, 0]);
		expect(ink).toEqual(bytes(light.symbol));
	});

	it('draw nothing too small to read, and are drawn whole once they can be read', async () => {
		// Capitals three pixels tall at this magnification, and six at twice it.
		const emM = 3 / ((face.capHeight / face.unitsPerEm) * middleOnly.pixelsPerMeter);
		renderer.setScene({ ...scene(0, 0), labels: [label({ key: 'small' }, emM)] }, light);
		renderer.setView(middleOnly);
		expect(await differing(light.paper, 8)).toBe(0);
		renderer.setView({ ...middleOnly, pixelsPerMeter: middleOnly.pixelsPerMeter * 2 });
		expect(await differing(light.paper, 8)).toBeGreaterThan(0);
	});

	it('leave out a name being typed over its label, and draw it again after', async () => {
		renderer.setScene({ ...scene(0, 0), labels: [label()] }, light);
		renderer.setView(middleOnly);
		renderer.setHiddenLabels(new Set(['holt']));
		expect((await pixelsFromMiddle([0, 0]))[0]).toEqual(bytes(light.paper));
		renderer.setHiddenLabels(new Set());
		expect((await pixelsFromMiddle([0, 0]))[0]).toEqual(bytes(light.symbol));
	});

	it('are drawn in another ink and halo while what they name is selected, and in their own after', async () => {
		renderer.setScene({ ...scene(0, 0), labels: [label()] }, light);
		renderer.setView(middleOnly);
		const inks = () => pixelsFromMiddle([0, 0], [stemHalfPx + pxOf(HALO_M) / 2, 0]);
		renderer.setChosenLabels([label()], '#0000ff', '#ff0000');
		expect(await inks()).toEqual([bytes('#0000ff'), bytes('#ff0000')]);
		// The name as set is left out where the selected one is drawn larger in its place, which stays lit.
		renderer.setHiddenLabels(new Set(['holt']));
		expect(await inks()).toEqual([bytes('#0000ff'), bytes('#ff0000')]);
		renderer.setHiddenLabels(new Set());
		renderer.setChosenLabels([], '#0000ff', '#ff0000');
		expect(await inks()).toEqual([bytes(light.symbol), bytes(light['symbol-halo'])]);
	});

	it('draw a name not on the map yet faded as told, over the land, and whole once it is taken in hand', async () => {
		const FADED = 0.5;
		renderer.setScene(scene(0, 0), light);
		renderer.setView(middleOnly);
		renderer.setPreviewLabels([label()], FADED);
		const [ink] = await pixelsFromMiddle([0, 0]);
		const symbol = bytes(light.symbol);
		const paper = bytes(light.paper);
		const ROUNDING = 2;
		for (let channel = 0; channel < symbol.length; channel++) {
			const inkByte = symbol[channel] ?? 0;
			const halfway = inkByte + ((paper[channel] ?? 0) - inkByte) * FADED;
			expect(Math.abs((ink?.[channel] ?? 0) - halfway)).toBeLessThanOrEqual(ROUNDING);
		}
		renderer.setPreviewLabels([label()]);
		expect((await pixelsFromMiddle([0, 0]))[0]).toEqual(bytes(light.symbol));
		renderer.setPreviewLabels([], FADED);
		expect((await pixelsFromMiddle([0, 0]))[0]).toEqual(bytes(light.paper));
	});

	it('give way to the overview’s as told, a name in both standing whole throughout, and nothing built again', async () => {
		const APART_PX = 60;
		const apartM = APART_PX / middleOnly.pixelsPerMeter;
		const set = label({ id: 'label/town', provenance: ['town'], key: 'town', x: MIDDLE - apartM });
		const both = label();
		const far = label({
			id: 'label/realm',
			provenance: ['realm'],
			key: 'realm',
			x: MIDDLE + apartM,
		});
		renderer.setScene({ ...scene(0, 0), labels: [set, both], overview: [both, far] }, light);
		renderer.setView(middleOnly);
		const inks = () => pixelsFromMiddle([-APART_PX, 0], [0, 0], [APART_PX, 0]);
		const [symbol, paper] = [bytes(light.symbol), bytes(light.paper)];
		renderer.setOverview(0);
		expect(await inks()).toEqual([symbol, symbol, paper]);
		const { builds } = renderer.labelsBuilt;
		renderer.setOverview(1);
		expect(await inks()).toEqual([paper, symbol, symbol]);
		renderer.setOverview(0);
		expect(await inks()).toEqual([symbol, symbol, paper]);
		expect(renderer.labelsBuilt.builds).toBe(builds);
	});

	describe('as the view is zoomed', () => {
		const APART_PX = 60;
		const FADE_MS = 400;
		const SLOW_FADE_MS = 1_600;
		const [symbol, paper] = [bytes(light.symbol), bytes(light.paper)];
		const town = () =>
			label({
				id: 'label/town',
				provenance: ['town'],
				key: 'town',
				x: MIDDLE - APART_PX / middleOnly.pixelsPerMeter,
			});
		/** The ink of the town's name and of the one in the middle, in a frame drawn for the asking. */
		const inks = () => {
			renderer.setView(middleOnly);
			return pixelsFromMiddle([-APART_PX, 0], [0, 0]);
		};
		/** How strong the town's name is, from 0 to 1. */
		const strength = async () => {
			const [red = 0] = (await inks())[0] ?? [];
			return ((paper[0] ?? 0) - red) / ((paper[0] ?? 0) - (symbol[0] ?? 0));
		};
		const partly = (share: number) => share > 0.1 && share < 0.9;

		// Regression: names that appear in turn popped onto the map, where the overview's names fade.
		it('fade in and out by themselves, where those that stay are whole throughout', async () => {
			renderer.setNames([label()]);
			renderer.setScene(scene(0, 0), light);
			expect(await inks()).toEqual([paper, symbol]);
			renderer.setNames([label(), town()], FADE_MS);
			await expect.poll(async () => partly(await strength())).toBe(true);
			expect((await inks())[1]).toEqual(symbol);
			const { builds } = renderer.labelsBuilt;
			await expect.poll(inks).toEqual([symbol, symbol]);
			expect(renderer.labelsBuilt.builds).toBe(builds);
			renderer.setNames([label()], FADE_MS);
			expect(await strength()).toBeGreaterThan(0.5);
			await expect.poll(async () => partly(await strength())).toBe(true);
			await expect.poll(inks).toEqual([paper, symbol]);
		});

		it('go on from as strong as they are where the zoom turns back', async () => {
			renderer.setNames([label()]);
			renderer.setScene(scene(0, 0), light);
			renderer.setNames([label(), town()], SLOW_FADE_MS);
			await expect.poll(strength).toBeGreaterThan(0.3);
			renderer.setNames([label()], SLOW_FADE_MS);
			const turned = await strength();
			expect(turned).toBeGreaterThan(0.1);
			expect(turned).toBeLessThan(0.7);
			renderer.setNames([label(), town()]);
			expect(await strength()).toBe(1);
		});

		it('leave the map at rest once they have faded', async () => {
			renderer.setNames([]);
			renderer.setScene(scene(0, 0), light);
			renderer.setNames([town()], FADE_MS);
			await expect.poll(strength).toBe(1);
			await frames(SETTLE_FRAMES);
			const { drawElements } = calls;
			await frames(SETTLE_FRAMES);
			expect(calls.drawElements).toBe(drawElements);
		});

		// Regression: a name enlarged to be read grew with the map and shrank back at every step of a zoom.
		it('keep one size on screen where they are held, until the view has reached the size they are set at', async () => {
			const at = middleOnly.pixelsPerMeter;
			renderer.setNames([{ ...label(), held: { pixelsPerMeter: at, least: 0.5 } }]);
			renderer.setScene(scene(0, 0), light);
			const isInk = async (closer: number, stems: number) => {
				renderer.setView({ ...middleOnly, pixelsPerMeter: at * closer });
				return (await pixelsFromMiddle([stemHalfPx * stems, 0]))[0]?.join() === symbol.join();
			};
			for (const closer of [1, 1.3, 1.9]) {
				expect(await isInk(closer, 0.85)).toBe(true);
				expect(await isInk(closer, 1.15)).toBe(false);
			}
			// At three times as close it is half of what it was made as, and so 1.5 times as wide.
			expect(await isInk(3, 1.2)).toBe(true);
			expect(await isInk(3, 1.65)).toBe(false);
		});
	});

	it('take another palette’s colors without building or uploading anything again', async () => {
		const shown = { ...scene(0, 0), labels: [label()] };
		renderer.setScene(shown, light);
		renderer.setView(middleOnly);
		await frames(SETTLE_FRAMES);
		const built = renderer.labelsBuilt;
		const uploads = calls.texImage2D + calls.texSubImage2D;
		const recolored: ResolvedPalette = { ...light, symbol: '#c8566c' };
		renderer.setScene(shown, recolored);
		const [ink] = await pixelsFromMiddle([0, 0]);
		expect(ink).toEqual(bytes(recolored.symbol));
		expect(renderer.labelsBuilt).toEqual(built);
		expect(calls.texImage2D + calls.texSubImage2D).toBe(uploads);
	});

	it('draw each glyph’s field once, however often its labels are built again', async () => {
		renderer.setScene({ ...scene(0, 0), labels: [label()] }, light);
		const { fields } = renderer.labelsBuilt;
		renderer.setScene(
			{ ...scene(0, 0), labels: [label({ key: 'moved', x: MIDDLE + 1_000 })] },
			light,
		);
		expect(renderer.labelsBuilt.fields).toBe(fields);
	});

	describe('under the sheet', () => {
		const sheetWord = () => label({ id: 'sheet/title', provenance: ['sheet'], key: 'title' });
		/** Paper of the sheet over the canvas's middle, in a color nothing else is drawn in. */
		const cover: MarkItem = {
			id: 'sheet/frame',
			provenance: ['sheet'],
			key: 'cover',
			x: MIDDLE,
			y: MIDDLE,
			heightM: 0,
			shapes: [
				{
					kind: 'polygon',
					points: [-EM_M, -EM_M, EM_M, -EM_M, EM_M, EM_M, -EM_M, EM_M],
					color: 'realm-1',
				},
			],
		};
		const withSheet = (marks: MarkItem[], labels: LabelItem[]): Scene => ({
			...scene(0, 0),
			sheet: { bounds: scene(0, 0).extent, marks, labels },
		});

		it('are hidden by its marks, and its own words are drawn over those', async () => {
			renderer.setScene({ ...withSheet([cover], []), labels: [label()] }, light);
			renderer.setView(middleOnly);
			expect((await pixelsFromMiddle([0, 0]))[0]).toEqual(bytes(light['realm-1']));
			renderer.setScene({ ...withSheet([cover], [sheetWord()]), labels: [label()] }, light);
			expect((await pixelsFromMiddle([0, 0]))[0]).toEqual(bytes(light.symbol));
		});

		it('see its words drawn at any size, as a print shows them, where a name as small is left out', async () => {
			// Capitals three pixels tall: less than a name needs to be drawn.
			const emM = 3 / ((face.capHeight / face.unitsPerEm) * middleOnly.pixelsPerMeter);
			const small = { key: 'small', id: 'sheet/title', provenance: ['sheet'] };
			renderer.setScene(withSheet([], [label(small, emM)]), light);
			renderer.setView(middleOnly);
			expect(await differing(light.paper, 8)).toBeGreaterThan(0);
			renderer.setScene({ ...scene(0, 0), labels: [label({ key: 'small' }, emM)] }, light);
			expect(await differing(light.paper, 8)).toBe(0);
		});

		// Regression: a reopened world shows its stored scene before the faces are read, and the
		// sheet's words stayed undrawn until the next scene came.
		it('see its words drawn once the faces come after the scene', async () => {
			renderer.setFaces(new Map());
			renderer.setScene(withSheet([], [sheetWord()]), light);
			renderer.setView(middleOnly);
			expect((await pixelsFromMiddle([0, 0]))[0]).toEqual(bytes(light.paper));
			renderer.setFaces(new Map([['kiln-sans-regular', face]]));
			expect((await pixelsFromMiddle([0, 0]))[0]).toEqual(bytes(light.symbol));
		});
	});
});

describe('the map renderer', () => {
	// Regression: Pixi asked for every frame of the page for as long as a map was open.
	it('asks for no frame of the page while the map is at rest', async () => {
		renderer.setView(everything);
		renderer.setScene(scene(0, 0), light);
		await frames(SETTLE_FRAMES);
		const asked = vi.spyOn(window, 'requestAnimationFrame');
		await new Promise((resolve) => setTimeout(resolve, REST_MS));
		expect(asked).not.toHaveBeenCalled();
		asked.mockRestore();
	});

	// Regression: the canvas kept the density of the screen it opened on, blurred on a sharper one
	// and four times too large on a coarser one.
	it('draws at the density of the screen it is on, at the same size on the page', async () => {
		renderer.setView(everything);
		renderer.setScene(scene(0, 0), light);
		await frames(SETTLE_FRAMES);
		renderer.setView({ ...everything });
		const land = await middlePixel();
		expect(land).not.toEqual([0, 0, 0, 0]);
		for (const ratio of [2, 1, 3]) {
			renderer.setPixelRatio(ratio);
			expect(renderer.canvas.width).toBe(CANVAS_PX * ratio);
			expect(renderer.canvas.clientWidth).toBe(CANVAS_PX);
			// The next frame draws it anew: a canvas is emptied as it changes size.
			expect(await middlePixel()).toEqual(land);
		}
	});

	it('draws nothing of the map past where the sheet’s frame cuts it, and the whole map once nothing does', async () => {
		const SIDE_PX = 20;
		const westHalf = { minX: 0, minY: 0, maxX: MIDDLE, maxY: GRID * TILE_M };
		const land = scene(0, 0);
		renderer.setScene(
			{ ...land, sheet: { bounds: land.extent, cut: westHalf, marks: [], labels: [] } },
			light,
		);
		renderer.setView(middleOnly);
		const background = [0, 0, 0];
		expect(await pixelsFromMiddle([-SIDE_PX, 0], [SIDE_PX, 0])).toEqual([
			bytes(light.paper),
			background,
		]);
		renderer.setScene(land, light);
		expect(await pixelsFromMiddle([-SIDE_PX, 0], [SIDE_PX, 0])).toEqual([
			bytes(light.paper),
			bytes(light.paper),
		]);
	});

	it('takes a picture of part of the map, larger than its canvas too, and shows what it did before', async () => {
		const land = scene(0, 0);
		renderer.setScene(land, light);
		renderer.setView(middleOnly);
		renderer.setOverlay({ outlines: [throughMiddle(TILE_M)] }, overlayStyle);
		const before = await wholeCanvas();
		for (const widthPx of [CANVAS_PX / 2, CANVAS_PX * 2]) {
			const taken = renderer.picture(land.extent, widthPx);
			expect([taken.width, taken.height]).toEqual([widthPx, widthPx]);
			const pixelAt = (px: number) => [
				...(taken.getContext('2d')?.getImageData(px, px, 1, 1).data ?? []),
			];
			// The ground alone, without the outline through its middle, and none of it left blank.
			expect(pixelAt(widthPx / 2)).toEqual([...bytes(light.paper), 255]);
			expect(pixelAt(widthPx - 1)[3]).toBe(255);
		}
		expect((await wholeCanvas()).pixels).toEqual(before.pixels);
	});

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

	it('draws rough ground through every corner only where its cells are two pixels wide or more', async () => {
		const land = scene(LIFT_PER_M, 0);
		const items = land.items.map((item) => ({
			...item,
			key: 'rough',
			heights: item.heights.map((_, k) => (k % 2) * PEAK_M),
			maxHeightM: PEAK_M,
		}));
		renderer.setScene({ ...land, items }, light);
		const resolution = renderer.canvas.width / CANVAS_PX;
		const cornersAt = async (cellPx: number) => {
			await drawsFor({ ...middleOnly, pixelsPerMeter: cellPx / CELL_M / resolution });
			const before = cornersDrawn;
			const draws = await drawsFor({
				...middleOnly,
				centerX: MIDDLE + 1,
				pixelsPerMeter: cellPx / CELL_M / resolution,
			});
			return (cornersDrawn - before) / draws;
		};
		const every = await cornersAt(2.1);
		const second = await cornersAt(1.9);
		expect(second).toBeLessThan(every / 3);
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
							toBorder: new Float32Array(samples).fill(REALMS.noBorderCells),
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

describe('the open sea', () => {
	const SHALLOW_M = 200;
	const DEEP_M = 2_000;
	/** One depth under the whole scene. */
	const seaFloor = (depthM: number): SeaField => ({
		cellM: TILE_M,
		originI: 0,
		originJ: 0,
		width: GRID,
		height: GRID,
		depths: new Float32Array(GRID * GRID).fill(depthM),
		key: `${depthM} m`,
	});
	/** What PixiJS warns of when a texture is destroyed while a shader still has it bound. */
	const STILL_BOUND = '[BindGroup]';
	const stillBound = (warn: MockInstance<typeof console.warn>) =>
		warn.mock.calls.map((args) => args.join(' ')).filter((text) => text.includes(STILL_BOUND));

	// Regression: the open sea was drawn over its floor's grid alone, the land's box and a
	// margin, so with the whole world in view its texture stopped at an edge out at sea.
	it('is drawn past where its floor is known, as at the floor’s edge, as far as the world goes', async () => {
		// The world reaches a tile past the sea floor's grid every way; one tile of land stands in its middle.
		const world = {
			minX: -TILE_M,
			minY: -TILE_M,
			maxX: (GRID + 1) * TILE_M,
			maxY: (GRID + 1) * TILE_M,
		};
		renderer.setScene(
			{
				...scene(0, 0),
				extent: world,
				items: [tile(MIDDLE_TILE, MIDDLE_TILE, 0)],
				sea: seaFloor(SHALLOW_M),
			},
			light,
		);
		renderer.setView(everything);
		// West of the land: over the sea floor's grid, and past it, where the view ends.
		const tilePx = CANVAS_PX / (GRID + 1);
		const [over, past] = await pixelsFromMiddle([-tilePx, 0], [-CANVAS_PX / 2 + 4, 0]);
		expect(over).not.toEqual([0, 0, 0]);
		expect(past).toEqual(over);
	});

	it('takes another sea floor and leaves nothing bound to the one it let go of', async () => {
		const warn = vi.spyOn(console, 'warn');
		try {
			renderer.setView(everything);
			renderer.setScene({ ...scene(0, 0), sea: seaFloor(SHALLOW_M) }, light);
			await frames(SETTLE_FRAMES);
			renderer.setScene({ ...scene(0, 0), sea: seaFloor(DEEP_M) }, light);
			await frames(SETTLE_FRAMES);
			expect(stillBound(warn)).toEqual([]);
		} finally {
			warn.mockRestore();
		}
	});

	it('says that everything asked for is drawn, within the frame that draws it', async () => {
		await frames(SETTLE_FRAMES);
		renderer.setView(everything);
		renderer.setScene(scene(0, 0), light);
		await renderer.nextDrawing();
		// The canvas keeps no drawing past its frame: read any later, this would be clear.
		const context = renderer.canvas.getContext('webgl2');
		const pixel = new Uint8Array(CHANNELS);
		const { width, height } = renderer.canvas;
		context?.readPixels(width / 2, height / 2, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
		expect([...pixel.slice(0, 3)]).not.toEqual([0, 0, 0]);
	});

	it('leaves nothing bound to what it destroys when the renderer goes', async () => {
		const own = document.createElement('div');
		own.style.width = `${CANVAS_PX}px`;
		own.style.height = `${CANVAS_PX}px`;
		document.body.appendChild(own);
		const going = await MapRenderer.create(own, 0);
		const warn = vi.spyOn(console, 'warn');
		try {
			going.setView(everything);
			going.setScene({ ...scene(0, 0), sea: seaFloor(SHALLOW_M) }, light);
			await frames(SETTLE_FRAMES);
			going.destroy();
			expect(stillBound(warn)).toEqual([]);
		} finally {
			warn.mockRestore();
			own.remove();
		}
	});
});

describe('lines over the surface', () => {
	/** A line a thirty-second of a tile thick, on a rim half as wide again on either side. */
	const LINE_M = TILE_M / 32;
	const RIM_M = LINE_M / 2;
	/** The view shows half a tile: this far from its middle to its edge. */
	const HALF_VIEW_M = TILE_M / 4;
	const pxOf = (meters: number) => meters * middleOnly.pixelsPerMeter;
	/** A stretch running east across the whole view, through its middle, on ground this high. */
	const across = (heightM = 0, y = MIDDLE): LineRun => ({
		points: Float64Array.from([MIDDLE - HALF_VIEW_M, y, MIDDLE + HALF_VIEW_M, y]),
		heightsM: Float32Array.from([heightM, heightM]),
		fromM: 0,
	});
	const line = (parts: Partial<LineItem> = {}): LineItem => ({
		id: 'route/way',
		provenance: ['way'],
		key: 'solid',
		look: { widthM: LINE_M, color: 'symbol', rim: { widthM: RIM_M, color: 'symbol-halo' } },
		runs: [across()],
		...parts,
	});

	it('are drawn over the land: ink along the line, and its rim either side', async () => {
		renderer.setScene({ ...scene(0, 0), lines: [line()] }, light);
		renderer.setView(middleOnly);
		const [ink, rim, land] = await pixelsFromMiddle(
			[0, 0],
			[0, pxOf(LINE_M / 2 + RIM_M / 2)],
			[0, pxOf(LINE_M * 3)],
		);
		expect(ink).toEqual(bytes(light.symbol));
		expect(rim).toEqual(bytes(light['symbol-halo']));
		expect(land).toEqual(bytes(light.paper));
	});

	it('lie over the band along one that is selected, which shows on either side of its rim', async () => {
		const PAST_PX = 4;
		renderer.setScene({ ...scene(0, 0), lines: [line()] }, light);
		renderer.setView(middleOnly);
		const widthPx = pxOf(LINE_M + 2 * RIM_M) + 2 * PAST_PX;
		const { points } = across();
		renderer.setOverlay({ bands: [{ lines: [points], color: 0x00ff00, widthPx }] }, overlayStyle);
		const places = [0, pxOf(LINE_M / 2 + RIM_M / 2), widthPx / 2 - PAST_PX / 2, widthPx] as const;
		const [ink, rim, band, land] = await pixelsFromMiddle(
			...places.map((down): [number, number] => [0, down]),
		);
		expect(ink).toEqual(bytes(light.symbol));
		expect(rim).toEqual(bytes(light['symbol-halo']));
		expect(band).toEqual(bytes('#00ff00'));
		expect(land).toEqual(bytes(light.paper));
		renderer.setOverlay({}, overlayStyle);
	});

	it('have a band that is cut where ground hides the line, and round at the line’s own end', async () => {
		const west: LineRun = {
			points: Float64Array.from([MIDDLE - HALF_VIEW_M, MIDDLE, MIDDLE, MIDDLE]),
			heightsM: Float32Array.from([0, 0]),
			fromM: 0,
		};
		const widthPx = pxOf(LINE_M * 6);
		const band = { lines: [west.points], color: 0x00ff00, widthPx };
		// Past the end of the line, within the band's round end.
		const past: [number, number] = [widthPx * 0.35, 0];
		renderer.setView(middleOnly);
		renderer.setScene({ ...scene(0, 0), lines: [line({ key: 'open', runs: [west] })] }, light);
		renderer.setOverlay({ bands: [band] }, overlayStyle);
		expect(await pixelsFromMiddle(past)).toEqual([bytes('#00ff00')]);
		const cut = line({ key: 'hidden', runs: [{ ...west, hidden: { end: 0 } }] });
		renderer.setScene({ ...scene(0, 0), lines: [cut] }, light);
		renderer.setOverlay({ bands: [band] }, overlayStyle);
		expect(await pixelsFromMiddle(past)).toEqual([bytes(light.paper)]);
		renderer.setOverlay({}, overlayStyle);
	});

	it('are drawn in the dashes the scene cuts, on a rim that runs unbroken under them', async () => {
		// A dash and a gap, twice over, across the view from its west edge.
		const DASH_M = HALF_VIEW_M / 2;
		const dashed = line({
			key: 'dashed',
			look: { ...line().look, dashM: [DASH_M, DASH_M] },
		});
		renderer.setScene({ ...scene(0, 0), lines: [dashed] }, light);
		renderer.setView(middleOnly);
		const fromWest = (meters: number) => pxOf(meters - HALF_VIEW_M);
		const [dash, gap, next] = await pixelsFromMiddle(
			[fromWest(DASH_M / 2), 0],
			[fromWest(DASH_M * 1.5), 0],
			[fromWest(DASH_M * 2.5), 0],
		);
		expect(dash).toEqual(bytes(light.symbol));
		expect(gap).toEqual(bytes(light['symbol-halo']));
		expect(next).toEqual(bytes(light.symbol));
	});

	it('are drawn with their ties: ink across the line where a tie lies, and none between two', async () => {
		// Ties a quarter of the view apart from its west edge, reaching well clear of the line and its rim.
		const EVERY_M = HALF_VIEW_M / 2;
		const TIE_M = LINE_M * 8;
		const tied = line({
			key: 'tied',
			look: { ...line().look, ties: { everyM: EVERY_M, lengthM: TIE_M, widthM: LINE_M } },
		});
		renderer.setScene({ ...scene(0, 0), lines: [tied] }, light);
		renderer.setView(middleOnly);
		const fromWest = (meters: number) => pxOf(meters - HALF_VIEW_M);
		const beside = pxOf(TIE_M / 4);
		const [onTie, between] = await pixelsFromMiddle(
			[fromWest(EVERY_M), beside],
			[fromWest(EVERY_M * 1.5), beside],
		);
		expect(onTie).toEqual(bytes(light.symbol));
		expect(between).not.toEqual(bytes(light.symbol));
	});

	it('draw a dash too short to see as a dot as wide as the line: the round of its two ends', async () => {
		// Dots a quarter of the view apart, from its west edge.
		const DOT_M = LINE_M / 1_000;
		const APART_M = HALF_VIEW_M / 2 - DOT_M;
		const dotted = line({ key: 'dotted', look: { ...line().look, dashM: [DOT_M, APART_M] } });
		renderer.setScene({ ...scene(0, 0), lines: [dotted] }, light);
		renderer.setView(middleOnly);
		const fromWest = (meters: number) => pxOf(meters - HALF_VIEW_M);
		const second = HALF_VIEW_M / 2;
		const [middle, within, beside, between] = await pixelsFromMiddle(
			[fromWest(second), 0],
			[fromWest(second), pxOf(LINE_M / 4)],
			[fromWest(second + LINE_M), 0],
			[fromWest(second * 1.5), 0],
		);
		expect(middle).toEqual(bytes(light.symbol));
		expect(within).toEqual(bytes(light.symbol));
		// Past the dot's round edge the rim shows, as it does between two dots.
		expect(beside).toEqual(bytes(light['symbol-halo']));
		expect(between).toEqual(bytes(light['symbol-halo']));
	});

	describe('thinner than a pixel, or not much wider', () => {
		/** A width of the canvas's own pixels, in meters where the view shows the middle alone. */
		const metersOf = (pixels: number) =>
			(pixels * CANVAS_PX) / renderer.canvas.width / middleOnly.pixelsPerMeter;
		/** How much ink each column of the canvas holds, in whole pixels of it. */
		const inkByColumn = async (lines: LineItem[]) => {
			renderer.setView(middleOnly);
			renderer.setScene({ ...scene(0, 0), lines }, light);
			const { width, height, pixels } = await wholeCanvas();
			const [paper = 0] = bytes(light.paper);
			const [ink = 0] = bytes(light.symbol);
			return Array.from({ length: width }, (_, x) => {
				let sum = 0;
				for (let y = 0; y < height; y++) {
					sum += (paper - (pixels[(y * width + x) * CHANNELS] ?? 0)) / (paper - ink);
				}
				return sum;
			});
		};
		const drawn = (widthM: number, points: number[], dashM?: [number, number]) =>
			line({
				key: `${widthM}/${points}/${dashM}`,
				look: { widthM, color: 'symbol', ...(dashM ? { dashM } : {}) },
				runs: [
					{
						points: Float64Array.from(points),
						heightsM: new Float32Array(points.length / 2),
						fromM: 0,
					},
				],
			});
		const EDGE_COLUMNS = 4;

		// Regression: the edges of a road, a third of a pixel wide where a world is seen whole, were a
		// string of light and dark flecks.
		it.each([0.3, 0.6, 1, 1.8])('are as strong all along at %f pixels wide', async (widthPx) => {
			for (const slope of [0.04, 0.3]) {
				const riseM = slope * HALF_VIEW_M;
				const points = [MIDDLE - HALF_VIEW_M, MIDDLE - riseM, MIDDLE + HALF_VIEW_M, MIDDLE + riseM];
				const columns = await inkByColumn([drawn(metersOf(widthPx), points)]);
				// A sloping line stands taller in a column than it is wide.
				const expected = widthPx * Math.hypot(1, slope);
				for (const ink of columns.slice(EDGE_COLUMNS, -EDGE_COLUMNS)) {
					expect(Math.abs(ink - expected)).toBeLessThan(Math.max(0.05, expected * 0.1));
				}
			}
		});

		it('hold as much ink in dashes and in dots as those cover', async () => {
			const widthPx = 0.6;
			const lengthPx = renderer.canvas.width;
			const level = [MIDDLE - HALF_VIEW_M, MIDDLE, MIDDLE + HALF_VIEW_M, MIDDLE];
			const roundEnds = Math.PI * (widthPx / 2) ** 2;
			for (const [dashPx, gapPx] of [
				[5, 3],
				[0.01, 3.99],
			] as const) {
				const dashM: [number, number] = [metersOf(dashPx), metersOf(gapPx)];
				const columns = await inkByColumn([drawn(metersOf(widthPx), level, dashM)]);
				const ink = columns.reduce((sum, each) => sum + each, 0);
				const expected = (lengthPx / (dashPx + gapPx)) * (dashPx * widthPx + roundEnds);
				expect(Math.abs(ink / expected - 1)).toBeLessThan(0.1);
			}
		});
	});

	it('are round at a sharp turn, and reach no farther past it than half their width', async () => {
		// West to the middle and nearly straight back: a plain join would run far out east.
		const turning = line({
			key: 'turning',
			look: { widthM: LINE_M, color: 'symbol' },
			runs: [
				{
					points: Float64Array.from([
						MIDDLE - HALF_VIEW_M,
						MIDDLE - LINE_M,
						MIDDLE,
						MIDDLE,
						MIDDLE - HALF_VIEW_M,
						MIDDLE + LINE_M,
					]),
					heightsM: new Float32Array(3),
					fromM: 0,
				},
			],
		});
		renderer.setScene({ ...scene(0, 0), lines: [turning] }, light);
		renderer.setView(middleOnly);
		const [within, past] = await pixelsFromMiddle(
			[pxOf(LINE_M * 0.35), 0],
			[pxOf(LINE_M * 0.75), 0],
		);
		expect(within).toEqual(bytes(light.symbol));
		expect(past).toEqual(bytes(light.paper));
	});

	it('have a square end where ground hides them and a round end otherwise', async () => {
		// The stretch ends in the middle of the view.
		const west: LineRun = {
			points: Float64Array.from([MIDDLE - HALF_VIEW_M, MIDDLE, MIDDLE, MIDDLE]),
			heightsM: Float32Array.from([0, 0]),
			fromM: 0,
		};
		const reach = LINE_M / 2 + RIM_M;
		// `past` is hidden only by a round end, and `corner` only by a square one.
		const past: [number, number] = [pxOf(reach * 0.8), 0];
		const corner: [number, number] = [-pxOf(reach * 0.15), pxOf(reach * 0.85)];
		renderer.setView(middleOnly);
		renderer.setScene({ ...scene(0, 0), lines: [line({ key: 'ends', runs: [west] })] }, light);
		expect(await pixelsFromMiddle(past)).toEqual([bytes(light['symbol-halo'])]);
		const cut = line({ key: 'cut', runs: [{ ...west, hidden: { end: 0 } }] });
		renderer.setScene({ ...scene(0, 0), lines: [cut] }, light);
		const [beyond, inCorner] = await pixelsFromMiddle(past, corner);
		expect(beyond).toEqual(bytes(light.paper));
		expect(inCorner).toEqual(bytes(light['symbol-halo']));
	});

	it('are cut at the slant of the ground that hides them', async () => {
		const SLANT = 1;
		const reach = LINE_M / 2 + RIM_M;
		const cut = line({
			key: 'slanted',
			runs: [
				{
					points: Float64Array.from([MIDDLE - HALF_VIEW_M, MIDDLE, MIDDLE, MIDDLE]),
					heightsM: Float32Array.from([0, 0]),
					fromM: 0,
					hidden: { end: SLANT },
				},
			],
		});
		renderer.setScene({ ...scene(0, 0), lines: [cut] }, light);
		renderer.setView(middleOnly);
		// The line runs east, so its right side is the south one, which is cut farther on.
		const [south, north] = await pixelsFromMiddle(
			[pxOf(reach * 0.5), pxOf(reach * 0.9)],
			[-pxOf(reach * 0.5), -pxOf(reach * 0.9)],
		);
		expect(south).toEqual(bytes(light['symbol-halo']));
		expect(north).toEqual(bytes(light.paper));
	});

	it('are drawn where the ground they run on is drawn: up the page by its height', async () => {
		const liftedBy = PEAK_M * LIFT_PER_M;
		const high = {
			...scene(LIFT_PER_M, PEAK_M),
			lines: [line({ runs: [across(PEAK_M, MIDDLE + liftedBy)] })],
		};
		renderer.setScene(high, light);
		renderer.setView(middleOnly);
		expect((await middlePixel()).slice(0, 3)).toEqual(bytes(light.symbol));
		// Taken for running at sea level, the same line is drawn where it runs: off the middle.
		const low = line({ key: 'low', runs: [across(0, MIDDLE + liftedBy)] });
		renderer.setScene({ ...high, lines: [low] }, light);
		expect((await middlePixel()).slice(0, 3)).not.toEqual(bytes(light.symbol));
	});

	it('are drawn in parts of the map: a line that is another redraws its part and no other', async () => {
		/** A short line that begins at a point of the map's middle row. */
		const begun = (id: string, x: number, key = 'solid'): LineItem =>
			line({
				id: `route/${id}`,
				provenance: [id],
				key,
				runs: [
					{
						points: Float64Array.from([x, MIDDLE, x + LINE_M * 4, MIDDLE]),
						heightsM: Float32Array.from([0, 0]),
						fromM: 0,
					},
				],
			});
		const west = begun('west', TILE_M / 4);
		const east = (key?: string) => begun('east', GRID * TILE_M - TILE_M / 4, key);
		renderer.setScene({ ...scene(0, 0), lines: [west, east()] }, light);
		const first = renderer.partsPainted.lines;
		expect(first).toBe(2);
		renderer.setScene({ ...scene(0, 0), lines: [west, east()] }, light);
		expect(renderer.partsPainted.lines).toBe(first);
		renderer.setScene({ ...scene(0, 0), lines: [west, east('rerouted')] }, light);
		expect(renderer.partsPainted.lines).toBe(first + 1);
		// Another tilt draws every line somewhere else: both parts are drawn again.
		renderer.setScene({ ...scene(LIFT_PER_M, 0), lines: [west, east('rerouted')] }, light);
		expect(renderer.partsPainted.lines).toBe(first + 3);
	});

	it('lay no line’s rim over another’s ink, though the two are drawn in different parts of the map', async () => {
		// A line from the map's west through the view's middle, and one that begins beside the
		// middle and crosses it there: beside the crossing the first's ink lies in the second's rim.
		const through = line({
			id: 'route/through',
			provenance: ['through'],
			runs: [
				{
					points: Float64Array.from([TILE_M / 4, MIDDLE, GRID * TILE_M - TILE_M / 4, MIDDLE]),
					heightsM: Float32Array.from([0, 0]),
					fromM: 0,
				},
			],
		});
		const crossing = line({
			id: 'route/crossing',
			provenance: ['crossing'],
			runs: [
				{
					points: Float64Array.from([MIDDLE, MIDDLE - HALF_VIEW_M, MIDDLE, MIDDLE + HALF_VIEW_M]),
					heightsM: Float32Array.from([0, 0]),
					fromM: 0,
				},
			],
		});
		const inTheRim = pxOf(LINE_M / 2 + RIM_M / 2);
		for (const lines of [
			[through, crossing],
			[crossing, through],
		]) {
			renderer.setScene({ ...scene(0, 0), lines }, light);
			renderer.setView(middleOnly);
			const [onThrough, onCrossing] = await pixelsFromMiddle([inTheRim, 0], [0, inTheRim]);
			expect(onThrough).toEqual(bytes(light.symbol));
			expect(onCrossing).toEqual(bytes(light.symbol));
		}
		expect(renderer.partsPainted.lines).toBeGreaterThanOrEqual(2);
	});

	it('lie under the marks: where a mark stands on a line, the mark is what shows', async () => {
		const PLATE_M = LINE_M * 4;
		const mark: MarkItem = {
			id: 'point/holt',
			provenance: ['holt'],
			key: 'plate',
			x: MIDDLE,
			y: MIDDLE,
			heightM: 0,
			shapes: [{ kind: 'disc', radiusM: PLATE_M, color: 'symbol-halo' }],
		};
		renderer.setScene({ ...scene(0, 0), lines: [line()], marks: [mark] }, light);
		renderer.setView(middleOnly);
		const [onMark, beyond] = await pixelsFromMiddle([0, 0], [pxOf(PLATE_M * 1.5), 0]);
		expect(onMark).toEqual(bytes(light['symbol-halo']));
		expect(beyond).toEqual(bytes(light.symbol));
	});

	it('take another palette’s colors without uploading a tile again, and go with their scene', async () => {
		const land = { ...scene(0, 0), lines: [line()] };
		renderer.setScene(land, light);
		renderer.setView(middleOnly);
		await middlePixel();
		const uploads = calls.texImage2D + calls.texSubImage2D;
		const inked: ResolvedPalette = { ...light, symbol: '#aa3311' };
		renderer.setScene(land, inked);
		expect((await middlePixel()).slice(0, 3)).toEqual(bytes(inked.symbol));
		expect(calls.texImage2D + calls.texSubImage2D).toBe(uploads);
		renderer.setScene(scene(0, 0), inked);
		expect((await middlePixel()).slice(0, 3)).toEqual(bytes(inked.paper));
	});
});

describe('the alignment grid as dots', () => {
	/** Crossings this far apart on the canvas, one of them at its middle. */
	const SPACING_PX = 64;
	const spacingM = SPACING_PX / middleOnly.pixelsPerMeter;
	const RADIUS_PX = 4;
	/** In a dot, off the lines through its crossing. */
	const OFF_LINES: [number, number] = [2, 2];
	/** In a color nothing in the scene is drawn in. */
	const DOT = [255, 0, 255];
	const world = { minX: 0, minY: 0, maxX: GRID * TILE_M, maxY: GRID * TILE_M };
	const dots = (extent = world, levels = [{ spacingM, alpha: 1 }]) => ({
		levels,
		extent,
		color: 0xff00ff,
		mark: { kind: 'dots' as const, radiusPx: RADIUS_PX },
	});
	/** At a crossing, well inside a dot's soft edge, beyond it, and midway between crossings. */
	const PLACES: [number, number][] = [
		[0, 0],
		[RADIUS_PX / 2, 0],
		[RADIUS_PX + 2, 0],
		[SPACING_PX / 2, SPACING_PX / 2],
	];

	beforeEach(() => {
		renderer.setScene(scene(0, 0), light);
		renderer.setView(middleOnly);
	});

	it('draws a dot of its radius at each crossing and nothing between them', async () => {
		const [at, inside, beyond, between] = await pixelsFromMiddle(...PLACES);
		renderer.setGrid(dots());
		const drawn = await pixelsFromMiddle(...PLACES);
		expect(drawn).toEqual([DOT, DOT, beyond, between]);
		expect([at, inside]).not.toContainEqual(DOT);
	});

	it('keeps the dots the same size on screen at any magnification', async () => {
		renderer.setGrid(dots());
		renderer.setView({ ...middleOnly, pixelsPerMeter: middleOnly.pixelsPerMeter * 2 });
		const [, inside, beyond] = await pixelsFromMiddle(...PLACES);
		expect(inside).toEqual(DOT);
		expect(beyond).not.toEqual(DOT);
	});

	it('draws no dot past the edge of its extent', async () => {
		renderer.setGrid(dots({ ...world, maxX: MIDDLE - spacingM / 2 }));
		const [middle, west] = await pixelsFromMiddle([0, 0], [-SPACING_PX, 0]);
		expect(middle).not.toEqual(DOT);
		expect(west).toEqual(DOT);
	});

	it('draws a crossing of a finer level at that level’s strength', async () => {
		const [before] = await pixelsFromMiddle([SPACING_PX / 2, 0]);
		renderer.setGrid(
			dots(world, [
				{ spacingM: spacingM / 2, alpha: 0.5 },
				{ spacingM, alpha: 1 },
			]),
		);
		const [coarse, fine] = await pixelsFromMiddle([0, 0], [SPACING_PX / 2, 0]);
		expect(coarse).toEqual(DOT);
		for (const [channel, value] of (fine ?? []).entries()) {
			const halfway = ((before?.[channel] ?? 0) + (DOT[channel] ?? 0)) / 2;
			expect(Math.abs(value - halfway)).toBeLessThanOrEqual(2);
		}
	});

	it('takes the dots away with the grid, or for lines', async () => {
		const [plain] = await pixelsFromMiddle(OFF_LINES);
		renderer.setGrid(dots());
		expect(await pixelsFromMiddle(OFF_LINES)).toEqual([DOT]);
		renderer.setGrid(undefined);
		expect(await pixelsFromMiddle(OFF_LINES)).toEqual([plain]);
		renderer.setGrid(dots());
		renderer.setGrid({ ...dots(), mark: { kind: 'lines', widthPx: 1 } });
		expect(await pixelsFromMiddle(OFF_LINES)).toEqual([plain]);
	});
});

describe('the brush’s trail', () => {
	const pxOf = (meters: number) => meters * middleOnly.pixelsPerMeter;
	const SIDE_M = TILE_M / 8;
	const HOLE_M = SIDE_M / 2;
	const INK = [0, 0, 0];
	/** A square about a point, wound counter-clockwise (a hole: clockwise). */
	const square = (x: number, y: number, halfM: number, hole = false) => {
		const corners = [
			x - halfM,
			y - halfM,
			x + halfM,
			y - halfM,
			x + halfM,
			y + halfM,
			x - halfM,
			y + halfM,
		];
		const ring = Float64Array.from(corners);
		if (!hole) return ring;
		const reversed = new Float64Array(ring.length);
		for (let i = 0; i < ring.length; i += 2) {
			reversed[i] = ring[ring.length - 2 - i] ?? 0;
			reversed[i + 1] = ring[ring.length - 1 - i] ?? 0;
		}
		return reversed;
	};

	it('leaves a ring’s holes open, each in the ring before it, however many rings come after', async () => {
		const westX = MIDDLE - SIDE_M * 1.5;
		const eastX = MIDDLE + SIDE_M * 1.5;
		renderer.setScene(scene(0, 0), light);
		renderer.setView(middleOnly);
		renderer.setOverlay(
			{
				trail: [
					square(westX, MIDDLE, SIDE_M),
					square(westX, MIDDLE, HOLE_M / 2, true),
					square(eastX, MIDDLE, SIDE_M),
					square(eastX, MIDDLE - HOLE_M, HOLE_M / 4, true),
					square(eastX, MIDDLE + HOLE_M, HOLE_M / 4, true),
					square(MIDDLE, MIDDLE, HOLE_M / 2),
				],
			},
			overlayStyle,
		);
		const offset = pxOf(SIDE_M * 1.5);
		const [west, westHole, east, eastHoles, middle, between] = await pixelsFromMiddle(
			[-offset, pxOf(HOLE_M * 0.75)],
			[-offset, 0],
			[offset, 0],
			[offset, pxOf(HOLE_M)],
			[0, 0],
			[pxOf(HOLE_M * 0.8), 0],
		);
		expect(west).toEqual(INK);
		expect(westHole).toEqual(bytes(light.paper));
		// The east ring's second hole is cut from it and from no ring drawn before it.
		expect(east).toEqual(INK);
		expect(eastHoles).toEqual(bytes(light.paper));
		expect(middle).toEqual(INK);
		expect(between).toEqual(bytes(light.paper));
	});

	// Regression: every stroke was drawn to a layer of its own, whose textures grew with it and
	// were held until the editor was left (79 MB after one long stroke on a laptop's screen).
	it('fades one stroke where it lies, and only strokes that may overlap as one layer', async () => {
		const faint = { ...overlayStyle, trailAlpha: 0.5 };
		const one = square(MIDDLE, MIDDLE, SIDE_M);
		const other = square(MIDDLE + SIDE_M, MIDDLE, SIDE_M);
		renderer.setScene(scene(0, 0), light);
		renderer.setView(middleOnly);
		const drawn = async (trail: Float64Array[]) => {
			const layers = vi.spyOn(WebGL2RenderingContext.prototype, 'bindFramebuffer');
			renderer.setOverlay({ trail }, faint);
			const [inOne, inBoth] = await pixelsFromMiddle([-pxOf(SIDE_M / 2), 0], [pxOf(SIDE_M / 2), 0]);
			const bound = layers.mock.calls.length;
			layers.mockRestore();
			return { inOne, inBoth, bound };
		};
		const none = await drawn([]);
		const alone = await drawn([one]);
		const both = await drawn([one, other]);
		for (const [at, channel] of bytes(light.paper).entries()) {
			expect(Math.abs((alone.inOne?.[at] ?? 0) - channel / 2)).toBeLessThanOrEqual(1);
		}
		expect(alone.bound).toBe(none.bound);
		expect(both.bound).toBeGreaterThan(none.bound);
		expect(both.inBoth).toEqual(both.inOne);
	});
});

describe('a lost WebGL context', () => {
	const TILES = GRID * GRID;
	const EM_M = 30_000;
	const FULL_VIEW_M = GRID * TILE_M;
	/** A scene with something of each kind the renderer keeps on the GPU. */
	function everyKind(face: Face): Scene {
		const land = scene(LIFT_PER_M, PEAK_M / 4);
		const samples = SURFACE_SAMPLES * SURFACE_SAMPLES;
		const items = land.items.map((item, at) =>
			at % 2 === 0
				? { ...item, canopy: new Float32Array(samples).fill(1), key: 'wooded' }
				: {
						...item,
						key: 'held',
						inland: Float32Array.from({ length: samples }, (_, k) => (k % SURFACE_SAMPLES) - 32),
						realms: {
							holders: new Uint8Array(samples).fill(1),
							colors: Uint8Array.of(1),
							edges: new Float32Array(samples),
							toBorder: new Float32Array(samples).fill(REALMS.noBorderCells),
						},
					},
		);
		const grid = { cellM: TILE_M, originI: 0, originJ: 0, width: GRID, height: GRID };
		return {
			...land,
			items,
			sea: { ...grid, depths: new Float32Array(TILES).fill(1_000), key: 'sea' },
			climate: {
				...grid,
				wetness: Float32Array.from({ length: TILES }, (_, k) => k / TILES),
				warmth: new Float32Array(TILES).fill(TEMPERATE),
				coolingPerM: 0,
				key: 'rain',
			},
			lines: [
				{
					id: 'route/way',
					provenance: ['way'],
					key: 'way',
					look: {
						widthM: TILE_M / 32,
						color: 'symbol',
						rim: { widthM: TILE_M / 64, color: 'symbol-halo' },
					},
					runs: [
						{
							points: Float64Array.from([0, MIDDLE / 2, FULL_VIEW_M, MIDDLE / 2]),
							heightsM: Float32Array.of(0, 0),
							fromM: 0,
						},
					],
				},
			],
			marks: [
				{
					id: 'point/holt',
					provenance: ['holt'],
					key: 'holt',
					x: MIDDLE,
					y: MIDDLE,
					heightM: 0,
					shapes: [{ kind: 'disc', radiusM: TILE_M / 16, color: 'symbol' }],
				},
			],
			labels: [
				{
					id: 'label/holt',
					provenance: ['holt'],
					key: 'I',
					text: 'I',
					x: MIDDLE + TILE_M / 2,
					y: MIDDLE,
					heightM: 0,
					face: 'kiln-sans-regular',
					emM: EM_M,
					color: 'symbol',
					halo: { color: 'symbol-halo', widthM: EM_M / 30 },
					glyphs: Float64Array.from([face.glyphOf('I'.codePointAt(0) ?? 0), 0, 0, 1, 0]),
					bounds: { minX: -EM_M, minY: -EM_M, maxX: EM_M, maxY: EM_M },
				},
			],
		};
	}

	/** Every pixel of the canvas, read in the frame it was drawn in. */
	function canvasPixels(): Promise<Uint8Array> {
		return new Promise((resolve) => {
			requestAnimationFrame(() => {
				const context = renderer.canvas.getContext('webgl2');
				const { width, height } = renderer.canvas;
				const pixels = new Uint8Array(width * height * CHANNELS);
				context?.readPixels(0, 0, width, height, context.RGBA, context.UNSIGNED_BYTE, pixels);
				resolve(pixels);
			});
		});
	}

	/** Takes the context away and gives it back, as a driver that restarts does. `meanwhile` runs while it is gone. */
	async function loseAndRestore(meanwhile: () => void = () => {}): Promise<void> {
		const { canvas } = renderer;
		const heard = (event: string) =>
			new Promise<void>((resolve) =>
				canvas.addEventListener(event, () => resolve(), { once: true }),
			);
		const extension = canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context');
		if (!extension) throw new Error('This browser cannot lose a context on purpose');
		const lost = heard('webglcontextlost');
		extension.loseContext();
		await lost;
		meanwhile();
		await frames(SETTLE_FRAMES);
		const restored = heard('webglcontextrestored');
		extension.restoreContext();
		await restored;
	}

	const differing = (one: Uint8Array, other: Uint8Array) =>
		one.reduce((count, value, k) => count + (value === other[k] ? 0 : 1), 0);

	let drawn: Scene;

	beforeEach(async () => {
		const face = new Face('kiln-sans-regular', await (await fetch(regularUrl)).arrayBuffer());
		drawn = everyKind(face);
		renderer.setFaces(new Map([['kiln-sans-regular', face]]));
		renderer.setGrid({
			levels: [{ spacingM: TILE_M / 2, alpha: 1 }],
			extent: { minX: 0, minY: 0, maxX: FULL_VIEW_M, maxY: FULL_VIEW_M },
			color: 0xff00ff,
			mark: { kind: 'dots', radiusPx: 3 },
		});
		renderer.setView(everything);
	});

	/** The picture of a scene, drawn while the context is there. */
	async function pictureOf(shown: Scene): Promise<Uint8Array> {
		renderer.setScene(shown, light);
		return canvasPixels();
	}

	it('comes back with the very picture it had', async () => {
		const before = await pictureOf(drawn);
		await loseAndRestore();
		expect(differing(before, await canvasPixels())).toBe(0);
	});

	it('comes back with what changed while it was gone', async () => {
		const [mark] = drawn.marks ?? [];
		if (!mark) throw new Error('no mark');
		const moved: Scene = {
			...drawn,
			items: drawn.items.map((item, at) =>
				at === 0 ? { ...item, key: 'bare', canopy: undefined } : item,
			),
			marks: [{ ...mark, key: 'moved', x: MIDDLE - TILE_M / 2 }],
		};
		const changed = await pictureOf(moved);
		const before = await pictureOf(drawn);
		expect(differing(changed, before)).toBeGreaterThan(0);
		await loseAndRestore(() => renderer.setScene(moved, light));
		expect(differing(changed, await canvasPixels())).toBe(0);
	});
});
