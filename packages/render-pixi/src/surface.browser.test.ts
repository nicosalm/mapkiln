// The screen and export must show the same surface (PLAN D27). Export runs the reference
// arithmetic in @map/scene; this draws the same tile with the shader and compares pixels.
import {
	type ClimateField,
	type ColorRole,
	groundSource,
	type InkedLook,
	nearestStretch,
	REALMS,
	type Rgb,
	RIVERS,
	type SeaField,
	SURFACE_MARGIN,
	SURFACE_SAMPLES,
	SURFACE_TILE_CELLS,
	type SurfaceItem,
	surfaceRaster,
	TEMPERATE,
	type TerrainLook,
	type TileRealms,
	type TileRivers,
} from '@map/scene';
import { Application } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { SurfaceRenderer } from './surface';

const CELL_M = 2_000;
const TILE_M = CELL_M * SURFACE_TILE_CELLS;
const PIXELS_PER_CELL = 4;
const SIZE = SURFACE_TILE_CELLS * PIXELS_PER_CELL;
const CHANNELS = 4;
/** GPUs round and filter a little differently: channels may differ by this much of 255. */
const TOLERANCE = 6;
/** The shoreline's blend reaches this far to either side of it... */
const SHORE_BLEND_PX = 1.5;
/** ...and within it the shader and the reference may differ by this much of 255. */
const SHORE_BLEND_TOLERANCE = 48;
/** Pixels this near the tile's edge belong to the tiles beyond it. */
const EDGE_PX = PIXELS_PER_CELL * 2;
const LIGHT_LENGTH = Math.sqrt(1 + 0.09 + 1.21);
/** The band under a silhouette is at least this much darker than the slope below it, of 255. */
const SILHOUETTE_DARKER_BY = 40;
/** Wet ground is at least this far from dry in some channel, of 255. */
const WET_DIFFERS_BY = 60;
/** A texture that is really there moves some pixel at least this far, of 255. */
const TEXTURE_DIFFERS_BY = 20;
/**
 * A step between two bands of water is one pixel of blend, which the shader may place a
 * fraction of a pixel off: this share of the water's pixels may differ for it, and no more.
 */
const BAND_EDGE_SHARE = 0.03;
const BANDS = 4;
/**
 * Ice breaks into floes at its margin, each with an edge one pixel of blend wide that the
 * shader may place a fraction of a pixel off: this share of the water's pixels may differ.
 */
const ICE_EDGE_SHARE = 0.12;
/** Where two crowns meet, the shader may find the other crown a fraction of a pixel off. */
const CROWN_EDGE_SHARE = 0.005;
/** Water this many cells out from the shore lies beyond the dark line along it. */
const OPEN_WATER_CELLS = 3;
/** In bands, at least this share of open water is on a band's own tone: the rest is the steps between. */
const LEVEL_SHARE_IN_BANDS = 0.9;
const INLAND_LIMIT_CELLS = 4;
/** A realm's band moves some pixel of its tile at least this far, of 255. */
const REALM_DIFFERS_BY = 30;
/**
 * A realm's edges, a line's sides and a strip's end are each one pixel of blend, which the
 * shader may place a fraction of a pixel off: this share of a tile's pixels may differ for them.
 */
const REALM_EDGE_SHARE = 0.03;
/** A pixel all on a border's line is within this of the line's own color, of 255, under its opacity. */
const LINE_WITHIN = 80;
const OFFSHORE_CELLS = 12;
const SEA_DEEP_M = 3_000;
const SEA_CELLS = 5;
/** A sea floor over the tile and beyond, coarser than the ground, deepening to the south-east. */
const sea: SeaField = {
	cellM: TILE_M / 3,
	originI: -1,
	originJ: -1,
	width: SEA_CELLS,
	height: SEA_CELLS,
	depths: Float32Array.from(
		{ length: SEA_CELLS * SEA_CELLS },
		(_, k) => (((k % SEA_CELLS) + Math.floor(k / SEA_CELLS)) * SEA_DEEP_M) / (SEA_CELLS + 1),
	),
	key: 'test sea',
};

/** Rain over the tile and beyond, on a grid of its own: soaked in the north-west, parched in the south-east. */
const RAIN_CELLS = 4;
const rain: ClimateField = {
	cellM: TILE_M / 2,
	originI: -1,
	originJ: -1,
	width: RAIN_CELLS,
	height: RAIN_CELLS,
	wetness: Float32Array.from(
		{ length: RAIN_CELLS * RAIN_CELLS },
		(_, k) => 1 - ((k % RAIN_CELLS) + Math.floor(k / RAIN_CELLS)) / (2 * (RAIN_CELLS - 1)),
	),
	warmth: new Float32Array(RAIN_CELLS * RAIN_CELLS).fill(TEMPERATE),
	coolingPerM: 0,
	key: 'test rain',
};

/** The same rain under every climate at once: warmth by the sea from none to full across the tile, cooling with height. */
const climates: ClimateField = {
	...rain,
	warmth: Float32Array.from(
		{ length: RAIN_CELLS * RAIN_CELLS },
		(_, k) => ((k % RAIN_CELLS) + Math.floor(k / RAIN_CELLS)) / (2 * (RAIN_CELLS - 1)),
	),
	coolingPerM: 2e-4,
	key: 'test climates',
};

/** The same rain where it is hot all over, at every height. */
const tropics: ClimateField = {
	...rain,
	warmth: new Float32Array(RAIN_CELLS * RAIN_CELLS).fill(1),
	key: 'test tropics',
};

/** The same rain where it is cold all over, at every height. */
const tundra: ClimateField = {
	...rain,
	warmth: new Float32Array(RAIN_CELLS * RAIN_CELLS).fill(0),
	key: 'test tundra',
};

const hex: Record<string, string> = {
	paper: '#fdfcfa',
	'land-wet': '#4f9a5c',
	'land-cold': '#b4b4c0',
	'land-cold-wet': '#6e828c',
	'land-hot': '#f0d296',
	'land-hot-wet': '#3ca03c',
	snow: '#ffffff',
	'water-shallow': '#dfe5ea',
	'water-shallow-cold': '#a0a8c8',
	'water-shallow-hot': '#80e0c8',
	'water-deep': '#8f9aa6',
	coast: '#23262b',
	'relief-shadow': '#2b2e33',
	'relief-light': '#ffffff',
	'relief-tint': '#8f8b84',
	'relief-tint-cold': '#8898b8',
	'relief-tint-hot': '#c08050',
	'cover-canopy': '#7f837d',
	'cover-canopy-dry': '#b0a060',
	'cover-canopy-cold': '#3c5a64',
	'cover-canopy-hot': '#288c32',
	'field-leaf': '#4c9a3c',
	'field-grain': '#e6c040',
	'field-plowed': '#8a5030',
	'field-line': '#203018',
	sand: '#f0c878',
	'sand-cold': '#a8a8a8',
	'sand-hot': '#e08850',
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
	'paint-warm': '#c27038',
	'paint-cool': '#5c8078',
	'piece-light': '#ece5d6',
	'piece-dark': '#34363d',
};
const palette = hex as Record<ColorRole, string>;
const rgb = (value: string): Rgb => [
	Number.parseInt(value.slice(1, 3), 16),
	Number.parseInt(value.slice(3, 5), 16),
	Number.parseInt(value.slice(5, 7), 16),
];
const colors = Object.fromEntries(
	Object.entries(hex).map(([role, value]) => [role, rgb(value)]),
) as Record<ColorRole, Rgb>;

/** How realms are shown where a test has any: a band this strong and this far in, a strip, a line. */
const REALM = { band: 0.34, bandCells: 17, strip: 0.3, stripCells: 3.5, lineCells: 1.1 };
/** A tile's realms hold their distances no farther than this many cells. */
const REALM_FAR_CELLS = REALM.bandCells + 2;
/** The colors of the realms the tests lay on a tile: the west's and the east's, by their numbers in the look's list. */
const REALM_COLORS = [2, 5] as const;

function look(liftPerM: number): TerrainLook {
	return {
		liftPerM,
		light: { x: -1 / LIGHT_LENGTH, y: 0.3 / LIGHT_LENGTH, z: 1.1 / LIGHT_LENGTH },
		exaggeration: 12,
		hardness: 0,
		shadow: { color: 'relief-shadow', opacity: 0.55 },
		highlight: { color: 'relief-light', opacity: 0.7 },
		wet: { color: 'land-wet', opacity: 0.8 },
		ground: {
			cold: { dry: 'land-cold', wet: 'land-cold-wet' },
			hot: { dry: 'land-hot', wet: 'land-hot-wet' },
			coldAt: 0.1,
			coolAt: 0.3,
			warmAt: 0.7,
			hotAt: 0.9,
		},
		snow: { color: 'snow', opacity: 0, below: 0.2, band: 0.1, steepest: 12, shed: 0, onTrees: 0 },
		ice: { color: 'sea-ice', opacity: 0, below: 0.15 },
		tint: {
			color: 'relief-tint',
			cold: 'relief-tint-cold',
			hot: 'relief-tint-hot',
			opacity: 0.1,
			fullM: 2_400,
			steepest: 10,
			onSteep: 0,
		},
		canopy: {
			color: 'cover-canopy',
			dry: 'cover-canopy-dry',
			cold: 'cover-canopy-cold',
			hot: 'cover-canopy-hot',
			opacity: 0.4,
			grainM: CELL_M * 2.1,
			relief: 0.5,
		},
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
			line: 'field-line',
			opacity: 0.8,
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
			opacity: 0.7,
			lengthM: CELL_M * 4.5,
			relief: 0.2,
			wind: { x: 0.8, y: 0.6 },
		},
		edge: { color: 'relief-edge', opacity: 0.6, widthM: CELL_M * 0.6 },
		water: {
			shallow: 'water-shallow',
			cold: 'water-shallow-cold',
			hot: 'water-shallow-hot',
			deep: 'water-deep',
			deepAtM: SEA_DEEP_M,
			bands: 0,
			wander: 0,
			wanderM: TILE_M,
		},
		coast: { color: 'coast', opacity: 0.75, widthM: CELL_M * 2.5, litShare: 0.35 },
		grain: { strength: 0, sizeM: TILE_M },
		realm: {
			band: REALM.band,
			bandM: REALM.bandCells * CELL_M,
			strip: REALM.strip,
			stripM: REALM.stripCells * CELL_M,
			line: { color: 'border', opacity: 0.75, widthM: REALM.lineCells * CELL_M },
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
	};
}

/**
 * Who holds a tile's ground. A border slants across it between a realm to the west and one
 * to the east, running overland in the north, down to `LINE_ENDS`, and carried by water in the
 * south, where no line is drawn; no one holds the south-east corner, and that frontier runs
 * overland.
 */
function held(): TileRealms {
	const holders = new Uint8Array(SURFACE_SAMPLES * SURFACE_SAMPLES);
	const edges = new Float32Array(holders.length);
	const toBorder = new Float32Array(holders.length);
	for (let b = 0; b < SURFACE_SAMPLES; b++) {
		for (let a = 0; a < SURFACE_SAMPLES; a++) {
			const x = a - SURFACE_MARGIN + 0.5;
			const y = b - SURFACE_MARGIN + 0.5;
			const k = b * SURFACE_SAMPLES + a;
			const { border, frontier } = realmEdges(x, y);
			holders[k] = frontier > 0 ? 0 : border < 0 ? 1 : 2;
			const edge = frontier > 0 ? frontier : Math.min(Math.abs(border), Math.abs(frontier));
			edges[k] = Math.min(REALM_FAR_CELLS, edge);
			toBorder[k] = Math.min(REALMS.noBorderCells, lineAway(x, y) - edge);
		}
	}
	return { holders, colors: Uint8Array.from(REALM_COLORS), edges, toBorder };
}

/** How far south, in cells, the border `held` draws runs overland. */
const LINE_ENDS = 30;
/** The border's direction, down the tile, as the way `realmEdges` measures from it says. */
const BORDER_WAY = { x: -0.28, y: 0.96 };

/** How far a point given in cells lies from the nearest edge that runs overland: the border's north, or the frontier. */
function lineAway(x: number, y: number): number {
	const { border, frontier } = realmEdges(x, y);
	const endX = 27 + ((32 - LINE_ENDS) * 0.28) / 0.96;
	const past = (x - endX) * BORDER_WAY.x + (y - LINE_ENDS) * BORDER_WAY.y;
	return Math.min(Math.abs(frontier), Math.hypot(border, Math.max(0, past)));
}

/** How far a point given in cells lies from the border `held` draws, east of it, and from its frontier, beyond it. */
function realmEdges(x: number, y: number): { border: number; frontier: number } {
	return { border: (x - 27) * 0.96 + (y - 32) * 0.28, frontier: (x + y - 101) * Math.SQRT1_2 };
}

/** A realm that holds the whole island: its only edge is the shore, which is no line. */
function heldIsland(): TileRealms {
	const holders = new Uint8Array(SURFACE_SAMPLES * SURFACE_SAMPLES);
	const edges = new Float32Array(holders.length);
	for (let b = 0; b < SURFACE_SAMPLES; b++) {
		for (let a = 0; a < SURFACE_SAMPLES; a++) {
			const ashore = islandAshore(
				(a - SURFACE_MARGIN + 0.5) * CELL_M,
				(b - SURFACE_MARGIN + 0.5) * CELL_M,
			);
			holders[b * SURFACE_SAMPLES + a] = ashore > 0 ? 1 : 0;
			edges[b * SURFACE_SAMPLES + a] = Math.min(REALM_FAR_CELLS, Math.abs(ashore));
		}
	}
	return {
		holders,
		colors: Uint8Array.of(REALM_COLORS[1]),
		edges,
		toBorder: new Float32Array(holders.length).fill(REALMS.noBorderCells),
	};
}

/** Rolling ground: slopes in every direction, none steep enough to fold out of sight. */
function rolling(x: number, y: number): number {
	const wave = TILE_M / 3;
	return 900 + 350 * Math.sin((x / wave) * Math.PI * 2) * Math.cos((y / wave) * Math.PI * 2);
}

/**
 * What the tile holds. 'worked' is farmland in the west and dunes in the east; 'covered' is rolling ground with trees thinning from west to east and
 * low ground in its southern half; 'island' is a round island rising from water all round;
 * 'rivers' is rolling ground crossed by a river that a thin stream joins.
 */
type Kind = 'bare' | 'covered' | 'worked' | 'island' | 'rivers' | 'ridge';

/**
 * Courses as points in cells from the tile's north-west corner, each with half the water's width
 * there. The second, the stream, is marked as a marsh's water: only a look that draws such
 * water finer tells it from a river's.
 */
const MARSH_COURSE = 1;
/** How far a bank's line reaches on a marsh's water, in the look that asks for a finer one there. */
const MARSH_SHARE = 0.2;
const COURSES: readonly (readonly [x: number, y: number, half: number][])[] = [
	[
		[6, 9, 1.2],
		[20, 16, 1.6],
		[30, 30, 2.1],
		[44, 38, 2.4],
		[58, 54, 2.6],
	],
	[
		[52, 6, 0.1],
		[44, 14, 0.3],
		[36, 20, 0.45],
		[30, 30, 0.6],
	],
];
const STRETCH_CELLS = 2;

/** The courses cut into short stretches and listed by square, as the engine hands them over. */
function listed(): TileRivers {
	const stretches: number[] = [];
	for (const [index, course] of COURSES.entries()) {
		for (let k = 0; k + 1 < course.length; k++) {
			const [ax, ay, halfA] = course[k] ?? [0, 0, 0];
			const [bx, by, halfB] = course[k + 1] ?? [0, 0, 0];
			const pieces = Math.ceil(Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2) / STRETCH_CELLS);
			for (let piece = 0; piece < pieces; piece++) {
				const from = piece / pieces;
				const to = (piece + 1) / pieces;
				stretches.push(
					ax + (bx - ax) * from,
					ay + (by - ay) * from,
					ax + (bx - ax) * to,
					ay + (by - ay) * to,
					halfA + (halfB - halfA) * from,
					halfA + (halfB - halfA) * to,
					index === MARSH_COURSE ? 1 : 0,
				);
			}
		}
	}
	const count = stretches.length / RIVERS.values;
	const squareCells = SURFACE_TILE_CELLS / RIVERS.buckets;
	const reach = squareCells * Math.SQRT1_2 + RIVERS.marginCells;
	const near = new Int16Array(RIVERS.buckets * RIVERS.buckets * RIVERS.slots).fill(RIVERS.none);
	for (let bj = 0; bj < RIVERS.buckets; bj++) {
		for (let bi = 0; bi < RIVERS.buckets; bi++) {
			const x = (bi + 0.5) * squareCells;
			const y = (bj + 0.5) * squareCells;
			const found: { index: number; bank: number }[] = [];
			for (let index = 0; index < count; index++) {
				const [ax = 0, ay = 0, bx = 0, by = 0, halfA = 0, halfB = 0] = stretches.slice(
					index * RIVERS.values,
					(index + 1) * RIVERS.values,
				);
				const lengthSquared = (bx - ax) ** 2 + (by - ay) ** 2;
				const along = Math.min(
					1,
					Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / lengthSquared),
				);
				const axis = Math.sqrt(
					(x - ax - (bx - ax) * along) ** 2 + (y - ay - (by - ay) * along) ** 2,
				);
				const bank = axis - (halfA + (halfB - halfA) * along);
				if (bank <= reach) found.push({ index, bank });
			}
			found
				.sort((a, b) => a.bank - b.bank || a.index - b.index)
				.slice(0, RIVERS.slots)
				.forEach(({ index }, slot) => {
					near[(bj * RIVERS.buckets + bi) * RIVERS.slots + slot] = index;
				});
		}
	}
	return { stretches: Float32Array.from(stretches), near };
}
const rivers = listed();

/** A ridge running east across the middle of the tile, steep enough to hide its north face. */
const RIDGE_M = 3_000;
const RIDGE_HALF_WIDTH_M = CELL_M * 6;
const ISLAND_RADIUS_M = TILE_M * 0.3;
const ISLAND_SLOPE = 0.02;

/** Distance from the island's shore in cells: positive on the island. */
function islandAshore(x: number, y: number): number {
	const fromCenter = Math.sqrt((x - TILE_M / 2) ** 2 + (y - TILE_M / 2) ** 2);
	return (ISLAND_RADIUS_M - fromCenter) / CELL_M;
}

/** Distance from the island's shore in cells, kept as the engine keeps it. */
function islandInland(x: number, y: number): number {
	return Math.min(INLAND_LIMIT_CELLS, Math.max(-OFFSHORE_CELLS, islandAshore(x, y)));
}

function tile(kind: Kind = 'bare', realms = false): SurfaceItem {
	const heights = new Float32Array(SURFACE_SAMPLES * SURFACE_SAMPLES);
	const inland = new Float32Array(heights.length).fill(2);
	for (let b = 0; b < SURFACE_SAMPLES; b++) {
		for (let a = 0; a < SURFACE_SAMPLES; a++) {
			const x = (a - SURFACE_MARGIN + 0.5) * CELL_M;
			const y = (b - SURFACE_MARGIN + 0.5) * CELL_M;
			const k = b * SURFACE_SAMPLES + a;
			if (kind === 'island') {
				inland[k] = islandInland(x, y);
				heights[k] =
					Math.max(0, ISLAND_RADIUS_M - Math.sqrt((x - TILE_M / 2) ** 2 + (y - TILE_M / 2) ** 2)) *
					ISLAND_SLOPE;
			} else if (kind === 'ridge') {
				heights[k] = RIDGE_M * Math.max(0, 1 - Math.abs(y - TILE_M / 2) / RIDGE_HALF_WIDTH_M);
			} else {
				heights[k] = rolling(x, y);
			}
		}
	}
	const cover = kind;
	return {
		kind: 'surface',
		id: 'surface/0,0',
		provenance: [],
		ti: 0,
		tj: 0,
		cellM: CELL_M,
		heights,
		inland,
		...(cover === 'worked'
			? {
					canopy: Float32Array.from(heights, (_, k) =>
						k % SURFACE_SAMPLES < SURFACE_SAMPLES * 0.6
							? -1 + (k % SURFACE_SAMPLES) / SURFACE_SAMPLES
							: 0,
					),
					flat: Float32Array.from(heights, (_, k) =>
						k % SURFACE_SAMPLES > SURFACE_SAMPLES * 0.55 ? -1 : k > heights.length / 2 ? 0.6 : 0,
					),
				}
			: {}),
		...(cover === 'covered'
			? {
					canopy: Float32Array.from(heights, (_, k) => 1 - (k % SURFACE_SAMPLES) / SURFACE_SAMPLES),
					flat: Float32Array.from(heights, (_, k) => (k > heights.length / 2 ? 0.8 : 0)),
				}
			: {}),
		...(kind === 'rivers' ? { rivers } : {}),
		...(realms ? { realms: kind === 'island' ? heldIsland() : held() } : {}),
		maxHeightM: Math.max(...heights),
	};
}

/** What the canvas shows: RGBA rows from the north. */
function readPixels(app: Application): Uint8Array {
	const gl = (app.renderer as unknown as { gl: WebGL2RenderingContext }).gl;
	const bottomUp = new Uint8Array(SIZE * SIZE * CHANNELS);
	gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, bottomUp);
	const pixels = new Uint8Array(bottomUp.length);
	for (let row = 0; row < SIZE; row++) {
		const from = (SIZE - 1 - row) * SIZE * CHANNELS;
		pixels.set(bottomUp.subarray(from, from + SIZE * CHANNELS), row * SIZE * CHANNELS);
	}
	return pixels;
}

/** The tile as the shader draws it. */
async function drawn(
	terrain: TerrainLook,
	kind: Kind = 'bare',
	climate?: ClimateField,
	realms = false,
): Promise<Uint8Array> {
	const app = new Application();
	await app.init({ width: SIZE, height: SIZE, preference: 'webgl', backgroundAlpha: 0 });
	const surface = new SurfaceRenderer();
	surface.setLook(terrain, CELL_M, palette);
	surface.setSea(sea, CELL_M);
	surface.setClimate(climate, CELL_M);
	surface.setCellPixels(PIXELS_PER_CELL);
	const { mesh, release } = surface.draw(tile(kind, realms));
	mesh.scale.set(PIXELS_PER_CELL);
	app.stage.addChild(mesh);
	app.render();
	const pixels = readPixels(app);
	release();
	surface.destroy();
	app.destroy(true);
	return pixels;
}

function reference(
	terrain: TerrainLook,
	kind: Kind = 'bare',
	climate?: ClimateField,
	realms = false,
): Uint8Array {
	const bounds = { minX: 0, minY: 0, maxX: TILE_M, maxY: TILE_M };
	const source = groundSource([tile(kind, realms)], sea, climate);
	return surfaceRaster(source, terrain, colors, bounds, SIZE, SIZE);
}

/** Whether a pixel of the island's tile lies on its shoreline, within the blend across it. */
function onIslandShore(row: number, column: number): boolean {
	const x = ((column + 0.5) / PIXELS_PER_CELL) * CELL_M;
	const y = ((row + 0.5) / PIXELS_PER_CELL) * CELL_M;
	return Math.abs(islandInland(x, y)) * PIXELS_PER_CELL < SHORE_BLEND_PX;
}

/**
 * Whether a pixel lies where a realm's look is crisp, within the blend across it: on an edge
 * itself, where one realm's color meets another's or none; at a line's sides and its end; and at
 * the strip's inner edge.
 */
function onRealmEdge(row: number, column: number): boolean {
	const x = (column + 0.5) / PIXELS_PER_CELL;
	const y = (row + 0.5) / PIXELS_PER_CELL;
	const { border, frontier } = realmEdges(x, y);
	const crisp = [0, REALM.lineCells / 2, REALM.stripCells];
	const near = (cells: number) =>
		crisp.some((at) => Math.abs(Math.abs(cells) - at) * PIXELS_PER_CELL < SHORE_BLEND_PX);
	return near(border) || near(frontier) || near(lineAway(x, y));
}

/** Whether a pixel of the island's tile lies at the inner edge of its realm's strip, within the blend across it. */
function onIslandStrip(row: number, column: number): boolean {
	const x = ((column + 0.5) / PIXELS_PER_CELL) * CELL_M;
	const y = ((row + 0.5) / PIXELS_PER_CELL) * CELL_M;
	return Math.abs(islandAshore(x, y) - REALM.stripCells) * PIXELS_PER_CELL < SHORE_BLEND_PX;
}

/** Whether a pixel lies on a bank of the rivers' tile, within the blend across it. */
function onRiverBank(row: number, column: number): boolean {
	const reading = nearestStretch(
		rivers,
		(column + 0.5) / PIXELS_PER_CELL,
		(row + 0.5) / PIXELS_PER_CELL,
	);
	return (
		reading !== undefined &&
		Math.abs(reading.axis - reading.half) * PIXELS_PER_CELL < SHORE_BLEND_PX
	);
}

/** The share of the tile's interior pixels where some channel differs by more than `tolerance`. */
function mismatchShare(
	actual: Uint8Array,
	expected: Uint8Array,
	tolerance: number,
	only: (row: number, column: number) => boolean = () => true,
): number {
	let compared = 0;
	let off = 0;
	for (let row = EDGE_PX; row < SIZE - EDGE_PX; row++) {
		for (let column = EDGE_PX; column < SIZE - EDGE_PX; column++) {
			if (!only(row, column)) continue;
			compared += 1;
			const k = (row * SIZE + column) * CHANNELS;
			for (let channel = 0; channel < CHANNELS; channel++) {
				if (Math.abs((actual[k + channel] ?? 0) - (expected[k + channel] ?? 0)) > tolerance) {
					off += 1;
					break;
				}
			}
		}
	}
	return off / compared;
}

/**
 * The share of the picked pixels whose red is that of one of the water's bands: shallow, deep,
 * or one of the even steps between.
 */
function shareOnBands(pixels: Uint8Array, only: (row: number, column: number) => boolean): number {
	const [shallow = 0] = colors['water-shallow'];
	const [deep = 0] = colors['water-deep'];
	const levels = Array.from({ length: BANDS + 1 }, (_, band) =>
		Math.round(shallow + ((deep - shallow) * band) / BANDS),
	);
	let picked = 0;
	let level = 0;
	for (let row = EDGE_PX; row < SIZE - EDGE_PX; row++) {
		for (let column = EDGE_PX; column < SIZE - EDGE_PX; column++) {
			if (!only(row, column)) continue;
			picked += 1;
			const red = pixels[(row * SIZE + column) * CHANNELS] ?? 0;
			if (levels.some((tone) => Math.abs(tone - red) <= 1)) level += 1;
		}
	}
	return level / picked;
}

/** The open sea alone, as the renderer's quad under the tiles draws it. */
async function drawnSea(terrain: TerrainLook, climate?: ClimateField): Promise<Uint8Array> {
	const app = new Application();
	await app.init({ width: SIZE, height: SIZE, preference: 'webgl', backgroundAlpha: 0 });
	const surface = new SurfaceRenderer();
	surface.setLook(terrain, CELL_M, palette);
	surface.setClimate(climate, CELL_M);
	const quad = surface.setSea(sea, CELL_M);
	if (!quad) throw new Error('a sea floor draws a quad');
	surface.setCellPixels(PIXELS_PER_CELL);
	const cellPx = (sea.cellM / CELL_M) * PIXELS_PER_CELL;
	quad.position.set(sea.originI * cellPx, sea.originJ * cellPx);
	quad.scale.set(sea.width * cellPx, sea.height * cellPx);
	app.stage.addChild(quad);
	app.render();
	const pixels = readPixels(app);
	surface.destroy();
	app.destroy(true);
	return pixels;
}

/**
 * The largest difference in any channel over the tile's interior, and how varied it is. A
 * lone tile ends in a cliff no real terrain has; rows the lift carries across it are left out.
 * `only` picks the pixels compared.
 */
function compare(
	actual: Uint8Array,
	expected: Uint8Array,
	liftedPx: number,
	only: (row: number, column: number) => boolean = () => true,
) {
	let worst = 0;
	let darkest = 255;
	let lightest = 0;
	for (let row = EDGE_PX + liftedPx; row < SIZE - EDGE_PX - liftedPx; row++) {
		for (let column = EDGE_PX; column < SIZE - EDGE_PX; column++) {
			if (!only(row, column)) continue;
			const k = (row * SIZE + column) * CHANNELS;
			for (let channel = 0; channel < CHANNELS; channel++) {
				worst = Math.max(
					worst,
					Math.abs((actual[k + channel] ?? 0) - (expected[k + channel] ?? 0)),
				);
			}
			darkest = Math.min(darkest, expected[k] ?? 0);
			lightest = Math.max(lightest, expected[k] ?? 0);
		}
	}
	return { worst, contrast: lightest - darkest };
}

const PIXEL_M = CELL_M / PIXELS_PER_CELL;
/** Strokes of paint at the test's scale, long enough to be seen at its pixels. */
const stroke = (x: number, y: number) => ({
	lengthM: CELL_M * 3,
	widthM: CELL_M * 0.6,
	along: { x, y },
	wobble: 1.5,
});
/** An inked look at the test's scale: every line some pixels wide, the hatching drawn as lines. */
const INKED_LOOK: InkedLook = {
	lineOpacity: 0.95,
	slopeCells: 2.2,
	light: {
		steps: [0.38, 0.66],
		tones: [0, 0.55, 1],
		litFrom: 0.35,
		lit: 0.75,
		softness: 0.2,
		litSoftness: 0.3,
	},
	edge: { least: 0.5, fadeShare: 0.15 },
	outline: { widthM: PIXEL_M * 1.5, window: 0.25, fadeM: CELL_M * 4, fadeFrom: 1 },
	forestLine: { at: 0.5, widthM: PIXEL_M * 2 },
	crown: { widthM: PIXEL_M, litShare: 0 },
	realmBand: { strength: 0.3, widthM: CELL_M * 5 },
	hatch: {
		from: 0.5,
		opacity: 0.9,
		softness: 0.35,
		spacingM: PIXEL_M * 5,
		across: { x: Math.SQRT1_2, y: Math.SQRT1_2 },
		crossAcross: { x: Math.SQRT1_2, y: -Math.SQRT1_2 },
		crossFrom: 0.9,
		least: 0.18,
		most: 0.6,
		wobble: 0.15,
		wobbleSpacings: 6,
	},
	paint: {
		stroke: stroke(0.906, -0.423),
		turned: stroke(0.906, 0.423),
		turnPatchM: CELL_M * 20,
		turnSharpness: 7,
		strength: 0.06,
		ragged: 0.12,
		patchM: CELL_M * 30,
		warm: 0.28,
		cool: 0.3,
		water: { lengthM: CELL_M * 6, widthM: CELL_M * 0.6, along: { x: 1, y: 0 }, wobble: 2 },
		waterRagged: 0.5,
		waterStrength: 0.6,
	},
};
/**
 * An inked surface is lines and steps, each one pixel of blend, which the shader may place a
 * fraction of a pixel off, and the outline is found from screen-space rates where the
 * reference measures on the ground: this share of a tile's pixels may differ for them.
 */
const INKED_EDGE_SHARE = 0.05;
/** The edge of a field is a pixel of blend too, which may lie a fraction of a pixel off: so many pixels may differ for it. */
const WORKED_EDGE_SHARE = 0.01;
/** Makes lines and rows large enough to be drawn in full at this tile's resolution, as they are up close. */
const closeUp = (terrain: TerrainLook): TerrainLook => ({
	...terrain,
	fields: { ...terrain.fields, lineM: CELL_M * 0.5, rowM: CELL_M * 1.4, rows: 0.4 },
});

describe('the surface shader', () => {
	it('draws fields and dunes as the reference does, field for field and crest for crest', async () => {
		const print = look(0);
		const inked: TerrainLook = { ...print, inked: INKED_LOOK };
		for (const [terrain, most] of [
			[print, WORKED_EDGE_SHARE],
			[closeUp(print), WORKED_EDGE_SHARE],
			[inked, INKED_EDGE_SHARE],
			[closeUp(inked), INKED_EDGE_SHARE],
		] as const) {
			const expected = reference(terrain, 'worked');
			// The fields and the sand are really there: the same ground without them looks otherwise.
			expect(
				mismatchShare(expected, reference(terrain), TOLERANCE * 2, () => true),
			).toBeGreaterThan(0.5);
			const actual = await drawn(terrain, 'worked');
			expect(mismatchShare(actual, expected, TOLERANCE * 2, () => true)).toBeLessThanOrEqual(most);
		}
	});

	it('draws fields in every climate, and their lines in snow, as the reference does', async () => {
		const plain = closeUp(look(0));
		const snowy: TerrainLook = { ...plain, snow: { ...plain.snow, opacity: 0.9 } };
		const expected = reference(snowy, 'worked', climates);
		// The climate is really there: the same ground in one mild climate looks otherwise. The west
		// half of the tile is farmland, and part of it is mild.
		expect(
			mismatchShare(expected, reference(snowy, 'worked', rain), TOLERANCE * 2, () => true),
		).toBeGreaterThan(0.15);
		const actual = await drawn(snowy, 'worked', climates);
		expect(mismatchShare(actual, expected, TOLERANCE * 2, () => true)).toBeLessThanOrEqual(
			WORKED_EDGE_SHARE,
		);
	});

	it('draws an inked surface as the reference does: steps, lines, hatching and paint', async () => {
		const print = {
			...look(0),
			hardness: 1,
			water: { ...look(0).water, bands: 3, wander: 0.3, wanderM: CELL_M * 10 },
		};
		const inked: TerrainLook = { ...print, inked: INKED_LOOK };
		for (const kind of ['bare', 'ridge', 'covered', 'island'] as const) {
			const expected = reference(inked, kind, undefined, kind === 'island');
			// It is really inked: the same ground printed differs from it.
			expect(
				compare(expected, reference(print, kind, undefined, kind === 'island'), 0).worst,
			).toBeGreaterThan(TEXTURE_DIFFERS_BY);
			const actual = await drawn(inked, kind, undefined, kind === 'island');
			const offShore = (row: number, column: number) =>
				kind !== 'island' || !onIslandShore(row, column);
			expect(mismatchShare(actual, expected, TOLERANCE * 2, offShore)).toBeLessThanOrEqual(
				INKED_EDGE_SHARE,
			);
		}
	});

	it('shades trees under snow in the even tone of their hatching, as the reference does', async () => {
		const print = { ...look(0), hardness: 1 };
		const snowy: TerrainLook = {
			...print,
			inked: INKED_LOOK,
			canopy: { ...print.canopy, relief: 2 },
			snow: { ...print.snow, opacity: 0.9, onTrees: 0.5 },
		};
		const expected = reference(snowy, 'covered', tundra);
		const actual = await drawn(snowy, 'covered', tundra);
		expect(mismatchShare(actual, expected, TOLERANCE * 2)).toBeLessThanOrEqual(INKED_EDGE_SHARE);
	});

	it('draws the open sea under the tiles in the same strokes as an inked tile’s own water', async () => {
		const print = {
			...look(0),
			water: { ...look(0).water, bands: 3, wander: 0.3, wanderM: CELL_M * 10 },
		};
		const inked: TerrainLook = { ...print, inked: INKED_LOOK };
		const bounds = { minX: 0, minY: 0, maxX: TILE_M, maxY: TILE_M };
		const open = surfaceRaster(groundSource([], sea), inked, colors, bounds, SIZE, SIZE);
		expect(mismatchShare(await drawnSea(inked), open, TOLERANCE * 2)).toBeLessThanOrEqual(
			BAND_EDGE_SHARE,
		);
	});

	it('tones flat-on ground exactly as the reference does', async () => {
		const terrain = look(0);
		const { worst, contrast } = compare(await drawn(terrain), reference(terrain), 0);
		expect(contrast).toBeGreaterThan(60);
		expect(worst).toBeLessThanOrEqual(TOLERANCE);
	});

	it('tones the ground by how wet and how high it is, as the reference does', async () => {
		const terrain = look(0);
		const expected = reference(terrain, 'bare', rain);
		// The rain is really there: the ground differs from the same ground with none...
		expect(compare(expected, reference(terrain), 0).worst).toBeGreaterThan(WET_DIFFERS_BY);
		// ...and the shader reads it where the reference does.
		const actual = await drawn(terrain, 'bare', rain);
		expect(compare(actual, expected, 0).worst).toBeLessThanOrEqual(TOLERANCE);
	});

	it('keeps wet ground under trees, low ground and water as the reference does', async () => {
		const terrain = look(0);
		for (const kind of ['covered', 'island'] as const) {
			const actual = await drawn(terrain, kind, rain);
			const expected = reference(terrain, kind, rain);
			const offShore = (row: number, column: number) => !onIslandShore(row, column);
			const compared = kind === 'island' ? offShore : undefined;
			expect(compare(actual, expected, 0, compared).worst).toBeLessThanOrEqual(TOLERANCE * 2);
		}
	});

	it('takes other rain without drawing the tile again', async () => {
		const terrain = look(0);
		const app = new Application();
		await app.init({ width: SIZE, height: SIZE, preference: 'webgl', backgroundAlpha: 0 });
		const surface = new SurfaceRenderer();
		surface.setLook(terrain, CELL_M, palette);
		surface.setSea(sea, CELL_M);
		surface.setClimate(undefined, CELL_M);
		surface.setCellPixels(PIXELS_PER_CELL);
		const { mesh, release } = surface.draw(tile());
		mesh.scale.set(PIXELS_PER_CELL);
		app.stage.addChild(mesh);
		app.render();
		surface.setClimate(rain, CELL_M);
		app.render();
		const pixels = readPixels(app);
		release();
		surface.destroy();
		app.destroy(true);
		expect(compare(pixels, reference(terrain, 'bare', rain), 0).worst).toBeLessThanOrEqual(
			TOLERANCE,
		);
	});

	it('draws tree cover and flat cover as the reference does, mound for mound', async () => {
		const terrain = look(0);
		const actual = await drawn(terrain, 'covered');
		const expected = reference(terrain, 'covered');
		const bare = reference(terrain);
		// The cover is really there: the covered tile differs from the bare one...
		expect(compare(expected, bare, 0).worst).toBeGreaterThan(40);
		// ...and the shader finds every mound where the reference does.
		expect(compare(actual, expected, 0).worst).toBeLessThanOrEqual(TOLERANCE * 2);
	});

	it("draws the shore, the water deepening and the land's shadow on it as the reference does", async () => {
		const terrain = look(0);
		const expected = reference(terrain, 'island');
		// Land, shallows, deep water and the shadowed shore are all in the picture.
		expect(compare(expected, expected, 0).contrast).toBeGreaterThan(100);
		const actual = await drawn(terrain, 'island');
		const offShore = (row: number, column: number) => !onIslandShore(row, column);
		expect(compare(actual, expected, 0, offShore).worst).toBeLessThanOrEqual(TOLERANCE * 2);
		// The shoreline is one pixel of blend, which the shader may place a fraction of a pixel
		// off: there it must only land between the land's tone and the water's.
		expect(compare(actual, expected, 0, onIslandShore).worst).toBeLessThanOrEqual(
			SHORE_BLEND_TOLERANCE,
		);
	});

	it('draws a river and the stream joining it from their exact courses, as the reference does', async () => {
		const terrain = look(0);
		const expected = reference(terrain, 'rivers');
		// The water is really there: the tile differs from the same ground without it.
		expect(compare(expected, reference(terrain), 0).worst).toBeGreaterThan(100);
		const actual = await drawn(terrain, 'rivers');
		const offBank = (row: number, column: number) => !onRiverBank(row, column);
		expect(compare(actual, expected, 0, offBank).worst).toBeLessThanOrEqual(TOLERANCE * 2);
		// A bank is one pixel of blend, as the shore is.
		expect(compare(actual, expected, 0, onRiverBank).worst).toBeLessThanOrEqual(
			SHORE_BLEND_TOLERANCE,
		);
	});

	it('draws a marsh’s water with the finer bank line a look asks for, as the reference does', async () => {
		const plain = look(0);
		const finer: TerrainLook = { ...plain, coast: { ...plain.coast, marshShare: MARSH_SHARE } };
		const expected = reference(finer, 'rivers');
		// The line is really finer: the stream differs from the same water drawn as a river's.
		expect(compare(expected, reference(plain, 'rivers'), 0).worst).toBeGreaterThan(
			TEXTURE_DIFFERS_BY,
		);
		const actual = await drawn(finer, 'rivers');
		const offBank = (row: number, column: number) => !onRiverBank(row, column);
		expect(compare(actual, expected, 0, offBank).worst).toBeLessThanOrEqual(TOLERANCE * 2);
		expect(compare(actual, expected, 0, onRiverBank).worst).toBeLessThanOrEqual(
			SHORE_BLEND_TOLERANCE,
		);
	});

	it('colors the ground by its climate and lays snow where the reference does', async () => {
		const plain = look(0);
		// Snow that the steeper of the rolling ground sheds most of.
		const snowy: TerrainLook = {
			...plain,
			snow: { ...plain.snow, opacity: 0.9, steepest: 3, shed: 0.7 },
		};
		// The ground stands hundreds of meters high, and cools as it climbs: polar in the
		// north-west of the tile, hot in the south-east, with every climate between.
		const expected = reference(snowy, 'bare', climates);
		// The climate is really there: ground under one mild climate looks otherwise...
		expect(compare(expected, reference(snowy, 'bare', rain), 0).worst).toBeGreaterThan(
			WET_DIFFERS_BY,
		);
		// ...as does the same ground with no snow to lie on it.
		expect(compare(expected, reference(plain, 'bare', climates), 0).worst).toBeGreaterThan(
			TEXTURE_DIFFERS_BY,
		);
		const actual = await drawn(snowy, 'bare', climates);
		expect(compare(actual, expected, 0).worst).toBeLessThanOrEqual(TOLERANCE * 2);
	});

	it('bares rock where the ground falls away steeply, in the color of each climate, as the reference does', async () => {
		const plain = look(0);
		const rocky: TerrainLook = {
			...plain,
			// No ground here is high enough to be rock for its height alone.
			tint: { ...plain.tint, opacity: 0.9, fullM: 1e6, steepest: 3, onSteep: 0.8 },
		};
		const expected = reference(rocky, 'ridge', climates);
		const soiled = { ...rocky, tint: { ...rocky.tint, onSteep: 0 } };
		expect(compare(expected, reference(soiled, 'ridge', climates), 0).worst).toBeGreaterThan(
			TEXTURE_DIFFERS_BY,
		);
		const actual = await drawn(rocky, 'ridge', climates);
		expect(compare(actual, expected, 0).worst).toBeLessThanOrEqual(TOLERANCE * 2);
	});

	it('colors the shallows by the climate and the deep in one color, on a tile and on the open sea, as the reference does', async () => {
		const terrain = look(0);
		const oneSea = {
			...terrain,
			water: { ...terrain.water, cold: terrain.water.shallow, hot: terrain.water.shallow },
		};
		const expected = reference(terrain, 'island', climates);
		expect(compare(expected, reference(oneSea, 'island', climates), 0).worst).toBeGreaterThan(
			TEXTURE_DIFFERS_BY,
		);
		const actual = await drawn(terrain, 'island', climates);
		const offShore = (row: number, column: number) => !onIslandShore(row, column);
		expect(compare(actual, expected, 0, offShore).worst).toBeLessThanOrEqual(TOLERANCE * 2);
		const bounds = { minX: 0, minY: 0, maxX: TILE_M, maxY: TILE_M };
		const open = surfaceRaster(
			groundSource([], sea, climates),
			terrain,
			colors,
			bounds,
			SIZE,
			SIZE,
		);
		expect(compare(await drawnSea(terrain, climates), open, 0).worst).toBeLessThanOrEqual(
			TOLERANCE,
		);
	});

	it('lays snow under the trees, unevenly on them and over low ground, as the reference does', async () => {
		const plain = look(0);
		const snowy: TerrainLook = { ...plain, snow: { ...plain.snow, opacity: 0.9, onTrees: 0.5 } };
		const actual = await drawn(snowy, 'covered', climates);
		const expected = reference(snowy, 'covered', climates);
		expect(compare(actual, expected, 0).worst).toBeLessThanOrEqual(TOLERANCE * 2);
	});

	it('colors each tree of a cold forest a little off the next one, as the reference does', async () => {
		const plain = look(0);
		// Dry leaves far from soaked ones in color, and no light on them: only a tree's own color tells it.
		const terrain: TerrainLook = {
			...plain,
			canopy: { ...plain.canopy, dry: plain.snow.color, opacity: 1, relief: 0 },
		};
		const even: TerrainLook = {
			...terrain,
			canopy: { ...terrain.canopy, dry: terrain.canopy.color },
		};
		const expected = reference(terrain, 'covered', tundra);
		expect(compare(expected, reference(even, 'covered', tundra), 0).worst).toBeGreaterThan(
			TEXTURE_DIFFERS_BY,
		);
		const actual = await drawn(terrain, 'covered', tundra);
		expect(compare(actual, expected, 0).worst).toBeLessThanOrEqual(TOLERANCE * 2);
	});

	it('draws a hot climate’s broad crowns, and the trees standing above them, as the reference does', async () => {
		const plain = look(0);
		// A hot climate in a mild one's colors, so that only the shape of its trees tells it.
		const terrain: TerrainLook = {
			...plain,
			ground: { ...plain.ground, hot: { dry: 'paper', wet: plain.wet.color } },
			canopy: { ...plain.canopy, hot: plain.canopy.color },
			flat: { ...plain.flat, hot: plain.flat.color },
		};
		const expected = reference(terrain, 'covered', tropics);
		// The trees there are really another shape: the same forest in a mild climate looks otherwise.
		expect(compare(expected, reference(terrain, 'covered', rain), 0).worst).toBeGreaterThan(
			TEXTURE_DIFFERS_BY,
		);
		const actual = await drawn(terrain, 'covered', tropics);
		expect(compare(actual, expected, 0).worst).toBeLessThanOrEqual(TOLERANCE * 2);
	});

	it('wears slopes with gullies and bumps as the reference does', async () => {
		const smooth = look(0);
		const terrain: TerrainLook = {
			...smooth,
			weathering: { gullies: 0.5, gullyM: CELL_M * 4, bumps: 0.2, bumpM: CELL_M * 2.5 },
		};
		const expected = reference(terrain);
		expect(compare(expected, reference(smooth), 0).worst).toBeGreaterThan(TEXTURE_DIFFERS_BY);
		expect(compare(await drawn(terrain), expected, 0).worst).toBeLessThanOrEqual(TOLERANCE * 2);
	});

	it.each([
		['mild', rain],
		['cold', tundra],
		['hot', tropics],
	] as const)(
		'gives crowns their leaves in a %s climate as the reference does',
		async (_, climate) => {
			const smooth = look(0);
			const terrain: TerrainLook = {
				...smooth,
				canopy: {
					...smooth.canopy,
					foliage: { ragged: 0.2, clumps: 0.4, toneSpread: 0.1, lit: 0.5 },
				},
			};
			const expected = reference(terrain, 'covered', climate);
			expect(compare(expected, reference(smooth, 'covered', climate), 0).worst).toBeGreaterThan(
				TEXTURE_DIFFERS_BY,
			);
			const actual = await drawn(terrain, 'covered', climate);
			expect(mismatchShare(actual, expected, TOLERANCE * 2)).toBeLessThanOrEqual(CROWN_EDGE_SHARE);
		},
	);

	it('lays snow on the lit side of leafy trees, with needles in the lee, as the reference does', async () => {
		const smooth = look(0);
		const snow = { ...smooth.snow, opacity: 0.9, onTrees: 0.5 };
		const foliage = { ragged: 0.14, clumps: 0.3, toneSpread: 0.1, lit: 0.5 };
		const even: TerrainLook = { ...smooth, snow };
		const terrain: TerrainLook = { ...even, canopy: { ...smooth.canopy, foliage } };
		for (const climate of [tundra, climates]) {
			const expected = reference(terrain, 'covered', climate);
			expect(compare(expected, reference(even, 'covered', climate), 0).worst).toBeGreaterThan(
				TEXTURE_DIFFERS_BY,
			);
			const actual = await drawn(terrain, 'covered', climate);
			expect(mismatchShare(actual, expected, TOLERANCE * 2)).toBeLessThanOrEqual(CROWN_EDGE_SHARE);
		}
	});

	it('gives inked crowns uneven outlines, and snow on their lit side, as the reference does', async () => {
		const print = look(0);
		const terrain: TerrainLook = {
			...print,
			inked: INKED_LOOK,
			snow: { ...print.snow, opacity: 0.9, onTrees: 0.5 },
			canopy: {
				...print.canopy,
				foliage: { ragged: 0.12, clumps: 0, toneSpread: 0.06, lit: 1 },
			},
		};
		for (const climate of [rain, tundra]) {
			const actual = await drawn(terrain, 'covered', climate);
			const expected = reference(terrain, 'covered', climate);
			expect(mismatchShare(actual, expected, TOLERANCE * 2)).toBeLessThanOrEqual(INKED_EDGE_SHARE);
		}
	});

	it('lays ice on cold water, floes and edges and all, where the reference does', async () => {
		const open = look(0);
		const icy: TerrainLook = { ...open, ice: { ...open.ice, opacity: 0.9, below: 0.45 } };
		// Warmth runs from none to full across the tile: the ice's edge crosses the island's sea.
		const expected = reference(icy, 'island', climates);
		const offShore = (row: number, column: number) => !onIslandShore(row, column);
		// The ice is really there: the same sea without it looks otherwise.
		expect(
			compare(expected, reference(open, 'island', climates), 0, offShore).worst,
		).toBeGreaterThan(TEXTURE_DIFFERS_BY);
		const actual = await drawn(icy, 'island', climates);
		// Its edge is one pixel of blend, as a band's is.
		expect(mismatchShare(actual, expected, TOLERANCE * 2, offShore)).toBeLessThanOrEqual(
			ICE_EDGE_SHARE,
		);
	});

	it('lays the same ice on the open sea under the tiles', async () => {
		const open = look(0);
		const icy: TerrainLook = { ...open, ice: { ...open.ice, opacity: 0.9, below: 0.45 } };
		const bounds = { minX: 0, minY: 0, maxX: TILE_M, maxY: TILE_M };
		const seaIn = (terrain: TerrainLook, climate: ClimateField) =>
			surfaceRaster(groundSource([], sea, climate), terrain, colors, bounds, SIZE, SIZE);
		const expected = seaIn(icy, climates);
		expect(compare(expected, seaIn(open, climates), 0).worst).toBeGreaterThan(TEXTURE_DIFFERS_BY);
		expect(
			mismatchShare(await drawnSea(icy, climates), expected, TOLERANCE * 2),
		).toBeLessThanOrEqual(ICE_EDGE_SHARE);
		// A map warm enough everywhere shows none.
		expect(compare(await drawnSea(icy, rain), seaIn(open, rain), 0).worst).toBeLessThanOrEqual(
			TOLERANCE,
		);
	});

	it('freezes and thaws water that is already drawn', async () => {
		const plain = look(0);
		const terrain: TerrainLook = { ...plain, ice: { ...plain.ice, opacity: 0.9, below: 0.45 } };
		const app = new Application();
		await app.init({ width: SIZE, height: SIZE, preference: 'webgl', backgroundAlpha: 0 });
		const surface = new SurfaceRenderer();
		surface.setLook(terrain, CELL_M, palette);
		surface.setClimate(tropics, CELL_M);
		const open = surface.setSea(sea, CELL_M);
		if (!open) throw new Error('a sea floor draws a quad');
		surface.setCellPixels(PIXELS_PER_CELL);
		const cellPx = (sea.cellM / CELL_M) * PIXELS_PER_CELL;
		open.position.set(sea.originI * cellPx, sea.originJ * cellPx);
		open.scale.set(sea.width * cellPx, sea.height * cellPx);
		const { mesh, release } = surface.draw(tile('island'));
		mesh.scale.set(PIXELS_PER_CELL);
		app.stage.addChild(open, mesh);
		const bounds = { minX: 0, minY: 0, maxX: TILE_M, maxY: TILE_M };
		const offShore = (row: number, column: number) => !onIslandShore(row, column);
		for (const climate of [tropics, tundra, tropics]) {
			surface.setClimate(climate, CELL_M);
			mesh.visible = true;
			app.render();
			const island = reference(terrain, 'island', climate);
			expect(compare(readPixels(app), island, 0, offShore).worst).toBeLessThanOrEqual(
				TOLERANCE * 2,
			);
			mesh.visible = false;
			app.render();
			const source = groundSource([], sea, climate);
			const alone = surfaceRaster(source, terrain, colors, bounds, SIZE, SIZE);
			expect(compare(readPixels(app), alone, 0).worst).toBeLessThanOrEqual(TOLERANCE * 2);
		}
		release();
		surface.destroy();
		app.destroy(true);
	});

	it('lays the print’s grain where the reference does', async () => {
		const plain = look(0);
		const textured: TerrainLook = { ...plain, grain: { strength: 0.25, sizeM: CELL_M * 3 } };
		const expected = reference(textured, 'bare', rain);
		// The texture is really there: the ground differs from the same ground without it...
		expect(compare(expected, reference(plain, 'bare', rain), 0).worst).toBeGreaterThan(
			TEXTURE_DIFFERS_BY,
		);
		// ...and the shader lays every speck where the reference does.
		const actual = await drawn(textured, 'bare', rain);
		expect(compare(actual, expected, 0).worst).toBeLessThanOrEqual(TOLERANCE * 2);
	});

	it('lays the same grain on water and on the trees', async () => {
		const textured: TerrainLook = { ...look(0), grain: { strength: 0.25, sizeM: CELL_M * 3 } };
		for (const kind of ['covered', 'island'] as const) {
			const actual = await drawn(textured, kind, rain);
			const expected = reference(textured, kind, rain);
			const offShore = (row: number, column: number) => !onIslandShore(row, column);
			const compared = kind === 'island' ? offShore : undefined;
			expect(compare(actual, expected, 0, compared).worst).toBeLessThanOrEqual(TOLERANCE * 2);
		}
	});

	it('shades as hard as the reference does', async () => {
		const soft = look(0);
		const hard: TerrainLook = { ...soft, hardness: 1 };
		const expected = reference(hard);
		expect(compare(expected, reference(soft), 0).worst).toBeGreaterThan(TEXTURE_DIFFERS_BY);
		expect(compare(await drawn(hard), expected, 0).worst).toBeLessThanOrEqual(TOLERANCE);
	});

	it('deepens water in bands with wandering edges, as the reference does', async () => {
		const smooth = look(0);
		const banded: TerrainLook = {
			...smooth,
			water: { ...smooth.water, bands: BANDS, wander: 0.3, wanderM: CELL_M * 10 },
		};
		const expected = reference(banded, 'island');
		// Bands are level tones: clear of the shore's line nearly all the water is on one of
		// them, where water deepening evenly mostly falls between.
		const openWater = (row: number, column: number) =>
			islandInland(
				((column + 0.5) / PIXELS_PER_CELL) * CELL_M,
				((row + 0.5) / PIXELS_PER_CELL) * CELL_M,
			) < -OPEN_WATER_CELLS;
		expect(shareOnBands(expected, openWater)).toBeGreaterThan(LEVEL_SHARE_IN_BANDS);
		expect(shareOnBands(reference(smooth, 'island'), openWater)).toBeLessThan(
			LEVEL_SHARE_IN_BANDS / 2,
		);
		const actual = await drawn(banded, 'island');
		const offShore = (row: number, column: number) => !onIslandShore(row, column);
		expect(mismatchShare(actual, expected, TOLERANCE * 2, offShore)).toBeLessThanOrEqual(
			BAND_EDGE_SHARE,
		);
	});

	it('draws the open sea under the tiles in the same bands and grain as the tiles’ own water', async () => {
		const plain = look(0);
		const banded: TerrainLook = {
			...plain,
			water: { ...plain.water, bands: BANDS, wander: 0.3, wanderM: CELL_M * 10 },
			grain: { strength: 0.25, sizeM: CELL_M * 3 },
		};
		const bounds = { minX: 0, minY: 0, maxX: TILE_M, maxY: TILE_M };
		const open = (terrain: TerrainLook) =>
			surfaceRaster(groundSource([], sea), terrain, colors, bounds, SIZE, SIZE);
		expect(mismatchShare(await drawnSea(banded), open(banded), TOLERANCE * 2)).toBeLessThanOrEqual(
			BAND_EDGE_SHARE,
		);
		// With neither, it deepens evenly, as before.
		expect(compare(await drawnSea(plain), open(plain), 0).worst).toBeLessThanOrEqual(TOLERANCE);
	});

	it('lifts the ground up the page as the reference does', async () => {
		const liftPerM = 12;
		const terrain = look(liftPerM);
		const liftedPx = Math.ceil(((1_250 * liftPerM) / CELL_M) * PIXELS_PER_CELL);
		const { worst } = compare(await drawn(terrain), reference(terrain), liftedPx);
		// Lifted corners are joined by flat triangles, the reference by curved patches.
		expect(worst).toBeLessThanOrEqual(TOLERANCE * 2);
	});

	it('darkens the ground under a silhouette, where a ridge hides what lies behind it', async () => {
		const liftPerM = 12;
		const terrain = look(liftPerM);
		// The north face falls faster than the tilt lifts it: it folds out of sight.
		expect((RIDGE_M / RIDGE_HALF_WIDTH_M) * liftPerM).toBeGreaterThan(1);
		const actual = await drawn(terrain, 'ridge');
		const expected = reference(terrain, 'ridge');
		const pxPerM = PIXELS_PER_CELL / CELL_M;
		// The tallest samples stand half a cell either side of the crest's line. The northern one
		// is drawn this far up the page; the edge lies in the few rows under it.
		const tallestM = RIDGE_M * (1 - CELL_M / 2 / RIDGE_HALF_WIDTH_M);
		const crestRow = Math.round((TILE_M / 2 - CELL_M / 2 - tallestM * liftPerM) * pxPerM);
		const edgeRows = Math.floor(terrain.edge.widthM * pxPerM);
		const brightness = (pixels: Uint8Array, from: number, to: number) => {
			let total = 0;
			for (let row = from; row < to; row++) {
				for (let column = EDGE_PX; column < SIZE - EDGE_PX; column++) {
					total += pixels[(row * SIZE + column) * CHANNELS] ?? 0;
				}
			}
			return total / ((to - from) * (SIZE - EDGE_PX * 2));
		};
		const underCrest = [crestRow, crestRow + edgeRows] as const;
		const face = [crestRow + edgeRows * 6, crestRow + edgeRows * 12] as const;
		for (const pixels of [actual, expected]) {
			expect(brightness(pixels, ...face) - brightness(pixels, ...underCrest)).toBeGreaterThan(
				SILHOUETTE_DARKER_BY,
			);
		}
		expect(
			Math.abs(brightness(actual, ...underCrest) - brightness(expected, ...underCrest)),
		).toBeLessThan(TOLERANCE);
	});

	it('lays a realm’s band inside its edge and a line on an overland border, as the reference does', async () => {
		const terrain = look(0);
		const expected = reference(terrain, 'bare', undefined, true);
		// The realms are really there: the tile differs from the same ground with no one holding it.
		expect(compare(expected, reference(terrain), 0).worst).toBeGreaterThan(REALM_DIFFERS_BY);
		const actual = await drawn(terrain, 'bare', undefined, true);
		const offEdges = (row: number, column: number) => !onRealmEdge(row, column);
		expect(compare(actual, expected, 0, offEdges).worst).toBeLessThanOrEqual(TOLERANCE);
		// An edge, a line's side and the strip's end are each a pixel of blend, which the shader
		// may place a fraction of a pixel off: there it lands between the tones either side.
		expect(compare(actual, expected, 0, onRealmEdge).worst).toBeLessThanOrEqual(
			SHORE_BLEND_TOLERANCE * 2,
		);
		expect(mismatchShare(actual, expected, TOLERANCE)).toBeLessThan(REALM_EDGE_SHARE);
	});

	it('draws no line where water carries a border, and none of a realm on ground no one holds', async () => {
		const terrain = look(0);
		const actual = await drawn(terrain, 'bare', undefined, true);
		const bare = await drawn(terrain);
		const at = (pixels: Uint8Array, x: number, y: number) => {
			const k =
				(Math.floor(y * PIXELS_PER_CELL) * SIZE + Math.floor(x * PIXELS_PER_CELL)) * CHANNELS;
			return [pixels[k] ?? 0, pixels[k + 1] ?? 0, pixels[k + 2] ?? 0];
		};
		const apart = (a: number[], b: number[]) =>
			Math.max(...a.map((channel, c) => Math.abs(channel - (b[c] ?? 0))));
		const [lineRed = 0] = colors.border;
		// On the border in the north, where it runs overland, the line is drawn: dark, as the border's color is.
		const onLine = at(actual, 27 + ((32 - 12) * 0.28) / 0.96, 12);
		expect(onLine[0]).toBeLessThan(lineRed + LINE_WITHIN);
		// On the border in the south, where water carries it, there is none: only the two bands meeting.
		const onWaterBorder = at(actual, 27 + ((32 - 50) * 0.28) / 0.96 + 0.4, 50);
		expect(onWaterBorder[0]).toBeGreaterThan(lineRed + REALM_DIFFERS_BY);
		// Deep in the corner no one holds, the ground is as it is with no realms at all.
		expect(apart(at(actual, 58, 58), at(bare, 58, 58))).toBeLessThanOrEqual(1);
		// Deep inside a realm, past its band, likewise.
		expect(apart(at(actual, 4, 40), at(bare, 4, 40))).toBeLessThanOrEqual(1);
	});

	it('lays a realm’s band along its shore, on the land alone, as the reference does', async () => {
		const terrain = look(0);
		const expected = reference(terrain, 'island', undefined, true);
		expect(compare(expected, reference(terrain, 'island'), 0).worst).toBeGreaterThan(
			REALM_DIFFERS_BY,
		);
		const actual = await drawn(terrain, 'island', undefined, true);
		const level = (row: number, column: number) =>
			!onIslandShore(row, column) && !onIslandStrip(row, column);
		expect(compare(actual, expected, 0, level).worst).toBeLessThanOrEqual(TOLERANCE * 2);
		const blends = (row: number, column: number) =>
			onIslandShore(row, column) || onIslandStrip(row, column);
		expect(compare(actual, expected, 0, blends).worst).toBeLessThanOrEqual(
			SHORE_BLEND_TOLERANCE * 2,
		);
		// The water beside the realm's shore is the water it was.
		const bare = await drawn(terrain, 'island');
		const atSea = (row: number, column: number) => {
			const x = ((column + 0.5) / PIXELS_PER_CELL) * CELL_M;
			const y = ((row + 0.5) / PIXELS_PER_CELL) * CELL_M;
			return islandAshore(x, y) < -1;
		};
		expect(compare(actual, bare, 0, atSea).worst).toBeLessThanOrEqual(1);
	});

	it('lifts a realm’s band and a border’s line with the ground they lie on', async () => {
		const liftPerM = 12;
		const terrain = look(liftPerM);
		const expected = reference(terrain, 'bare', undefined, true);
		const actual = await drawn(terrain, 'bare', undefined, true);
		// Lifted, an edge is drawn a little off where it lies flat-on, by the ground's height
		// there: the pixels that differ are the edges' own, and few more of them than flat-on.
		expect(mismatchShare(actual, expected, TOLERANCE * 2)).toBeLessThan(REALM_EDGE_SHARE * 2);
	});
});
