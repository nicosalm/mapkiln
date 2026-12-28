// The base heightfield h0 (DATA_MODEL §6, step 2), after mapgen4: heights in meters on a
// world-anchored grid, with how far each cell lies from the shore. Land rises gently inland
// from the natural coast; water is kept as far out as the coast is drawn. Painted relief is
// elevation intent, rising smoothly inward from the edge of what was painted; low intent
// gives rolling ground, and peaks blend in by the square of the intent, so plains become
// foothills and foothills become mountains without a step anywhere. Low ground slopes down from
// its edge with the plain, and runs on to the foot of whatever rises beside it. Peaks grow from a
// range's edge to its middle, as large as the range is wide, and stand at scattered,
// world-anchored points: repainting changes how high they reach, never where they are.
//
// Computed in tiles: a tile reads only the coast and relief within a padding that covers the
// farthest any of them reaches, so it is recomputed only when those change. One that comes out
// as it was is the very tile it was, so nothing built on it is worked out again.
import type { ReliefClass, TerrainGenerator } from '@map/packs';
import { type Bounds, type SeaField, SURFACE_TILE_CELLS, type TileRivers } from '@map/scene';
import { cosSin, Fingerprint, hashString, noise3 } from '@map/shared';
import { getBoundsPaths, type Paths64 } from 'clipper2-ts';
import { ContentDigest } from '../content-digest';
import { pathsDigest, pathsToRings, type WorldFrame } from '../geometry';
import {
	coarsen,
	cropGrid,
	depthInside,
	type Grid,
	localMax,
	maskWords,
	type Rows,
	rasterize,
	rowsOf,
	sampleGrid,
	signedDistance,
	WORD_DIGEST,
} from '../grid';
import { clamp01, smoothstep } from '../math';
import { type ScatterPoint, scatter, siteOf, sitePosition, variations } from '../scatter';
import { SegmentIndex } from '../segments';
import { roomAround, roomPadCells } from './edge';
import {
	NO_PEAK_PATCHES,
	type PeakPatches,
	peakOffsetOf,
	peakPatchesKey,
	peakPatchKey,
	peakScaleMost,
	peakScaleOf,
} from './peak-patches';
import { type PeakShape, peakShapeOf } from './peak-shapes';
import { SeaCache, seaField } from './sea';

const T = SURFACE_TILE_CELLS;
const PAD_EXTRA_CELLS = 2;
const LOWLAND_Z = 61.7;
const HILL_Z = 27.1;
const FOLD_Z = 83.3;
const MASSIF_Z = 45.9;
const SIZE_Z = 12.6;
const GULLY_Z = 71.3;
/** The finer cuts in a scarp are this many times closer together than its gullies. */
const GULLY_FINER = 2.7;
/**
 * For the ramp at its edge, how much room relief has around a point is judged within this
 * many cells: enough to tell a thin stroke, which must rise at once, from a wide one.
 */
const ROOM_CELLS = 15;
/**
 * Even the thinnest stroke is raised: the ground is fully in within this share of the room,
 * however short that is of the usual ramp.
 */
const RAMP_OF_ROOM = 0.35;
/** The widest relief rises more gently. Its ramp takes up this share of the room. */
const WIDE_RAMP_OF_ROOM = 0.6;
/** Slow changes take up most of the room. They are still complete along the middle of a thin stroke. */
const EASE_OF_ROOM = 0.85;
/** The two axes of the fold's bend read the noise this far apart, so they are unrelated. */
const FOLD_AXIS_OFFSET = 19.4;
const HALF = 0.5;
/** Distances inside the land are kept to this many cells: only the shore matters. */
const INLAND_LIMIT_CELLS = 4;
/**
 * A raster distance is only good to half a cell, too coarse to draw the shore from. Within
 * this many cells of the shore the distance is measured from the coastline itself...
 */
const EXACT_SHORE_CELLS = 2;
/** ...and eases into the raster distance over this many more. */
const SHORE_BLEND_CELLS = 2;
/** The coastline's segments are sorted into buckets this many cells wide. */
const SHORE_BUCKET_CELLS = 4;
const FULL_TURN = Math.PI * 2;
/**
 * A tile is told from what it was last computed from in blocks this many cells wide: half a
 * tile, which is as far beyond itself as a tile reads what is painted. Told apart by whole
 * tiles, a stroke would recompute every tile around the ones it reaches.
 */
const BLOCK_CELLS = T / 2;
/**
 * A faced peak's foot is a polygon around the circle a cone's would be. With the fewest
 * faces allowed (five), its corners lie this far out, as a share of the circle's radius.
 */
const FEWEST_FACES = 5;
const CORNER_REACH = 4 / (1 + Math.sqrt(5));
/**
 * A dome's height from its foot to its summit, as the way up goes from 0 to 1, is the way up
 * squared times (this, less the next times the way up): level at either end.
 */
const DOME_LEVEL = 3;
const DOME_EASE = 2;
/**
 * A dome stands above a straight slope from its summit to its foot by at most this much, as a
 * multiple of the slope's height at the same place: where it is three quarters of the way up.
 */
const DOME_BULGE = 9 / 8;

export interface ReliefArea {
	cls: ReliefClass;
	/** The class's natural outline on land, in world units; empty where nothing is painted. */
	outline: Paths64;
	/** For a plateau: the ground it still holds up under other relief painted over it. */
	under?: Paths64;
}

export interface HeightInput {
	/** The natural coastline, in world units. */
	land: Paths64;
	/** Every relief class of the pack, painted or not: together they define the intent. */
	relief: readonly ReliefArea[];
	generator: TerrainGenerator;
	frame: WorldFrame;
	metersPerMm: number;
	/** Peaks changed by hand, by the ids of the scatter points they stand at. */
	peaks?: PeakPatches;
}

/** One tile's cells, row by row from the north-west. */
export interface HeightTile {
	ti: number;
	tj: number;
	/**
	 * A digest of everything the tile holds: equal fingerprints mean equal tiles, so anything
	 * built on a tile is keyed by it.
	 */
	fingerprint: string;
	/** Height in meters at each cell center; zero on water. */
	heights: Float32Array;
	/**
	 * How far each cell center lies from the shore, in cells: positive on land, negative on
	 * water, exact near the shore. Kept to `INLAND_LIMIT_CELLS` inland and to the generator's
	 * offshore distance out to sea.
	 */
	inland: Float32Array;
	/**
	 * How far each cell lies into low ground that relief lets down, 0 to 1: none outside it,
	 * all the way once well inside. Absent where there is none.
	 */
	low?: Float32Array;
	/** How far each cell lies into low ground that holds water, 0 to 1. Absent where there is none. */
	marsh?: Float32Array;
	/**
	 * How far a plateau lifts each cell, in meters: cover that climbs only so high counts from its
	 * top. Absent where there is none.
	 */
	raised?: Float32Array;
	/**
	 * How much ground cover the watercourses near each cell leave it, 0 to 1: none in the water
	 * and at its banks, all of it clear of them. Absent where no watercourse comes near.
	 */
	clear?: Float32Array;
	/** The water of the watercourses on and near the tile. */
	rivers?: TileRivers;
	/** The peaks whose summits stand on the tile, by id. Absent where there are none. */
	summits?: readonly Summit[];
}

/**
 * A peak that shows on the map, as the terrain makes it: the id of the scatter point it stands
 * at, where its summit stands before the folds bend it, how far from there its foot lies, and
 * how high it stands, as a share of the tallest peaks.
 */
export interface Summit {
	id: string;
	x: number;
	y: number;
	footM: number;
	share: number;
	/** The most it may be scaled by: as far as makes it twice the largest peak a range makes. */
	mostScale: number;
}

/** Heights in meters on a world-anchored grid, kept for every tile with land or water near it. */
export interface Heights {
	/** The peaks changed by hand, standing on their own wherever they now stand. */
	standalone?: readonly Summit[];
	cellM: number;
	/** Water farther from the shore than this many cells is open water: no tile holds it. */
	offshoreCells: number;
	tiles: ReadonlyMap<string, HeightTile>;
	/** How deep the water is, everywhere; absent while there is no land. */
	sea?: SeaField;
}

export function tileKey(ti: number, tj: number): string {
	return `${ti},${tj}`;
}

/**
 * What of the map a tile's heights are read for, by its key: a reader reads the two cells
 * either side of a point, so a tile is read for points up to a cell past its edge.
 */
export function tileReadFor(heights: Heights, key: string): Bounds {
	const [ti = 0, tj = 0] = key.split(',').map(Number);
	const tileM = T * heights.cellM;
	return {
		minX: ti * tileM - heights.cellM,
		minY: tj * tileM - heights.cellM,
		maxX: (ti + 1) * tileM + heights.cellM,
		maxY: (tj + 1) * tileM + heights.cellM,
	};
}

/** The ground at world points, read between cell centers. */
export interface GroundReader {
	/** Height in meters; zero where no tile holds the point. */
	heightAt(x: number, y: number): number;
	/**
	 * How far the point lies from the shore, in cells: positive on land, negative on water.
	 * Where no tile holds it, it is open water, as far out as water is tracked.
	 */
	inlandAt(x: number, y: number): number;
}

/** A reader of the ground that knows its marshes too. */
export interface MarshReader extends GroundReader {
	/** How far a point lies into low ground that holds water, 0 to 1. */
	marshAt(x: number, y: number): number;
}

/** What of a tile's cells a reader reads. */
type ReadField = 'heights' | 'inland' | 'marsh';

/**
 * A reader of the ground that remembers the tile it read last: following a course point by
 * point, nearly every read lands on the same tile as the one before.
 */
export function groundReader(heights: Heights): MarshReader {
	let lastTi = Number.NaN;
	let lastTj = Number.NaN;
	let last: HeightTile | undefined;
	const cell = (field: ReadField, ci: number, cj: number, empty: number) => {
		const ti = Math.floor(ci / T);
		const tj = Math.floor(cj / T);
		if (ti !== lastTi || tj !== lastTj) {
			lastTi = ti;
			lastTj = tj;
			last = heights.tiles.get(tileKey(ti, tj));
		}
		return last ? (last[field]?.[(cj - tj * T) * T + ci - ti * T] ?? empty) : empty;
	};
	const valueAt = (field: ReadField, x: number, y: number, empty: number) => {
		const gx = x / heights.cellM - HALF;
		const gy = y / heights.cellM - HALF;
		const i = Math.floor(gx);
		const j = Math.floor(gy);
		const fx = gx - i;
		const fy = gy - j;
		const north = cell(field, i, j, empty) * (1 - fx) + cell(field, i + 1, j, empty) * fx;
		const south = cell(field, i, j + 1, empty) * (1 - fx) + cell(field, i + 1, j + 1, empty) * fx;
		return north * (1 - fy) + south * fy;
	};
	return {
		heightAt: (x, y) => valueAt('heights', x, y, 0),
		inlandAt: (x, y) => valueAt('inland', x, y, -heights.offshoreCells),
		marshAt: (x, y) => valueAt('marsh', x, y, 0),
	};
}

/** A painted outline as a mask over the region. */
interface OutlineMask {
	/** A digest of the outline: equal digests mean the same mask. */
	digest: string;
	mask: Uint8Array;
	/** The rows the outline reaches: the mask is empty on every other. */
	rows: Rows;
}

/**
 * What a field holds over each block of a region: two numbers that differ when its values
 * there do, both zero where it holds nothing. Only a cache key on this machine.
 */
interface Blocks {
	a: Int32Array;
	b: Int32Array;
	/** Whether the block holds anything. */
	any: Uint8Array;
}

/** A mask over the region, with what tells its tiles apart worked out once. */
interface RegionMask {
	mask: Uint8Array;
	/** The mask on the region's coarse grid: a cell is set where any of its cells is. */
	coarse: { grid: Grid; mask: Uint8Array };
	blocks: Blocks;
}

/** Everything painted with a class or any higher one: where, and the room it has there. */
interface PaintedZone extends RegionMask {
	room: RoomField;
	roomBlocks: Blocks;
}

/**
 * The masks and room fields of what is painted over a region, kept from one derive to the
 * next: most strokes change one outline and leave the others as they were, and each mask is
 * as large as the region. Only what the latest derive used is kept.
 */
class PaintedMemo {
	private key = '';
	private masks = new Map<string, OutlineMask>();
	private zones = new Map<string, PaintedZone>();
	private usedMasks = new Map<string, OutlineMask>();
	private usedZones = new Map<string, PaintedZone>();
	private landHeld?: { digest: string; region: RegionMask };

	/** Starts a derive: everything is forgotten if the region or how it is read has changed. */
	begin(key: string): void {
		if (key !== this.key) {
			this.masks.clear();
			this.zones.clear();
			this.landHeld = undefined;
			this.key = key;
		}
		this.usedMasks = new Map();
		this.usedZones = new Map();
	}

	/** Ends a derive: what it did not use is dropped. */
	end(): void {
		this.masks = this.usedMasks;
		this.zones = this.usedZones;
	}

	clear(): void {
		this.begin('');
		this.end();
	}

	/** The mask of an outline, or nothing for an empty one. */
	outlined(grid: Grid, outline: Paths64, quantumM: number): OutlineMask | undefined {
		return outline.length > 0 ? this.mask(grid, outline, quantumM) : undefined;
	}

	mask(grid: Grid, outline: Paths64, quantumM: number): OutlineMask {
		const digest = pathsDigest(outline);
		let held = this.masks.get(digest);
		if (!held) {
			const rings = pathsToRings(outline, quantumM);
			held = { digest, mask: rasterize(grid, rings), rows: rowsOf(grid, rings) };
		}
		this.usedMasks.set(digest, held);
		return held;
	}

	/** The land, with what is worked out from its mask: kept while the coastline stands. */
	land(
		grid: Grid,
		outline: Paths64,
		quantumM: number,
		make: (mask: Uint8Array, rows: Rows) => RegionMask,
	): RegionMask {
		const { digest, mask, rows } = this.mask(grid, outline, quantumM);
		if (this.landHeld?.digest !== digest) this.landHeld = { digest, region: make(mask, rows) };
		return this.landHeld.region;
	}

	/** The union of the given outlines as one mask, with its room read up to `beyondCells` past its edge. */
	zone(
		grid: Grid,
		outlines: readonly OutlineMask[],
		beyondCells: number,
		make: (mask: Uint8Array, rows: Rows, beyondCells: number) => PaintedZone,
	): PaintedZone {
		const key = `${beyondCells}:${outlines.map(({ digest }) => digest).join('+')}`;
		let held = this.zones.get(key);
		if (!held) {
			const [first, ...others] = outlines;
			let mask = first?.mask ?? new Uint8Array();
			const rows = { ...(first?.rows ?? { from: 0, to: 0 }) };
			if (others.length > 0) {
				mask = mask.slice();
				// Cells are 0 or 1, so a word of the one mask or'ed into the other joins four at
				// once, over the rows the other reaches.
				const words = maskWords(mask);
				const rowWords = grid.width / CELLS_PER_WORD;
				for (const other of others) {
					const added = maskWords(other.mask);
					for (let w = other.rows.from * rowWords; w < other.rows.to * rowWords; w++) {
						words[w] = (words[w] ?? 0) | (added[w] ?? 0);
					}
					if (other.rows.to > other.rows.from) {
						rows.from =
							rows.to > rows.from ? Math.min(rows.from, other.rows.from) : other.rows.from;
						rows.to = Math.max(rows.to, other.rows.to);
					}
				}
			}
			held = make(mask, rows, beyondCells);
		}
		this.usedZones.set(key, held);
		return held;
	}
}

/** Tile results from previous runs, reused while what a tile reads stands. */
export class HeightCache {
	tiles = new Map<string, HeightTile>();
	/** What each of those tiles was last computed from, by tile. */
	readBy = new Map<string, string>();
	/** Tiles found to be open water, by what they were computed from. */
	open = new Map<string, string>();
	sea = new SeaCache();
	painted = new PaintedMemo();
	/** The whole result as last built: returned as is while nothing it reads has changed. */
	last?: { inputs: string; heights: Heights };
	/** The coastline's segments by place, kept while the coastline stands. */
	coast?: { land: Paths64; quantumM: number; bucketM: number; index: SegmentIndex };
	computed = 0;
}

/**
 * How much room relief has around each point: how deep it runs nearby, as far as the largest
 * peaks need. It varies slowly, so it is kept on a coarse grid over the whole region, where
 * every tile reads the same values.
 */
interface RoomField {
	grid: Grid;
	/** How deep inside the relief each cell lies, in meters, up to the room the largest peaks need. */
	depth: Float64Array;
	/** The deepest the relief runs near each cell: about half its width there. */
	widest: Float64Array;
}

/** One step of the intent: a class's share of it, over everything painted at least that high. */
interface IntentLevel {
	/** How much of the intent this step adds once fully inside. */
	share: number;
	/** Cells painted with this class or any higher one, and their room; absent when there are none. */
	painted?: PaintedZone;
}

/** One step down into low ground: the extra depth of a class over the next shallower one, for every area at least that deep. */
interface BasinStep {
	dropM: number;
	/** Absent when nothing that deep is painted. */
	painted?: PaintedZone;
}

/** A class that lifts the ground to a flat top. `painted` is absent when the class is not on the map. */
interface Table {
	raiseM: number;
	painted?: PaintedZone;
}

/**
 * Masks over the whole region at the heightfield's cells: the land, each intent level, each step
 * into low ground, the marshes and each table.
 */
interface RegionMasks {
	grid: Grid;
	land: RegionMask;
	levels: IntentLevel[];
	basins: BasinStep[];
	marsh?: PaintedZone;
	tables: Table[];
}

/** One listed size of peak: its share of the largest size's spacing and of its height. */
interface PeakSize {
	sizeShare: number;
	heightShare: number;
}

/**
 * The sizes peaks are listed in, largest first. Each is a fixed step smaller than the last,
 * and a little lower than its width alone would make it, so foothills are gentler than peaks.
 * A peak of a size in between stands between its neighbors in height.
 */
function peakSizes(generator: TerrainGenerator): PeakSize[] {
	const sizes: PeakSize[] = [];
	let sizeShare = 1;
	let heightShare = 1;
	for (let k = 0; k < generator.peakSizes; k++) {
		sizes.push({ sizeShare, heightShare });
		sizeShare *= generator.peakSizeStep;
		heightShare *= generator.peakHeightStep;
	}
	return sizes;
}

/** Where a size falls in the list: the listed size at or above it, and how far toward the next. */
function placeInSizes(
	sizes: readonly PeakSize[],
	sizeShare: number,
): { larger: number; toNext: number } {
	let larger = 0;
	while (larger + 1 < sizes.length && (sizes[larger + 1]?.sizeShare ?? 0) > sizeShare) larger++;
	const from = sizes[larger]?.sizeShare ?? 1;
	const to = sizes[larger + 1]?.sizeShare ?? from;
	return { larger, toNext: from > to ? clamp01((from - sizeShare) / (from - to)) : 0 };
}

/** The room the largest peaks need: relief any deeper is as roomy as it gets. */
function roomCapMm(generator: TerrainGenerator): number {
	return generator.peakSpacingMm / generator.peakSizeOfRoom;
}

/** How far from its point the foot of the largest peak can lie, on paper. */
function peakFootMm(generator: TerrainGenerator): number {
	return (
		generator.peakSpacingMm *
		(generator.peakReachOfSpacing * CORNER_REACH + generator.foldOfSpacing)
	);
}

/**
 * How deep inside a painted edge relief has settled, in cells: beyond the room the largest
 * peaks need and the foot of any peak still growing, moving the edge farther away changes
 * nothing.
 */
export function reliefSettledCells(generator: TerrainGenerator): number {
	const coarseMm = generator.coarseCells * generator.cellMm;
	return Math.ceil((roomCapMm(generator) + coarseMm + peakFootMm(generator)) / generator.cellMm);
}

function roomField(
	coarse: { grid: Grid; mask: Uint8Array },
	generator: TerrainGenerator,
	metersPerMm: number,
): RoomField {
	const capM = roomCapMm(generator) * metersPerMm;
	const depth = depthInside(coarse.grid, coarse.mask);
	for (let k = 0; k < depth.length; k++) depth[k] = Math.min(depth[k] ?? 0, capM);
	const reach = Math.ceil(capM / coarse.grid.cell);
	return { grid: coarse.grid, depth, widest: localMax(coarse.grid, depth, reach) };
}

/**
 * What a level's relief calls for at a point. Read from the region's coarse fields and
 * world-anchored noise only, so every tile places and shapes a peak alike.
 */
interface PeakPlaces {
	/**
	 * The spacing of peaks wanted at a point, in meters, or infinity where there are none. Peaks
	 * are small at a range's edge and grow toward its middle, as large there as the range is
	 * wide, and a little larger here and smaller there in patches.
	 */
	spacingAt(x: number, y: number): number;
	/**
	 * How much of its size's full height a peak standing at a point has, 0 to 1. A range's
	 * outer belt is foothills: low for their size at the edge, standing taller the farther in,
	 * so a range meets the plain as gentle ground and not as a wall.
	 */
	standingAt(x: number, y: number): number;
}

function peakPlaces(
	room: RoomField,
	generator: TerrainGenerator,
	metersPerMm: number,
	seed: number,
): PeakPlaces {
	const largestM = generator.peakSpacingMm * metersPerMm;
	let smallestM = largestM;
	for (let k = 1; k < generator.peakSizes; k++) smallestM *= generator.peakSizeStep;
	const wavelengthM = generator.peakSizeWavelengthMm * metersPerMm;
	/** How far in from the range's edge a point lies, as a share of the way to its middle. */
	const wayAt = (x: number, y: number): { way: number; widest: number } | undefined => {
		const widest = sampleGrid(room.grid, room.widest, x, y);
		if (widest <= 0) return undefined;
		const depth = sampleGrid(room.grid, room.depth, x, y);
		return depth > 0 ? { way: clamp01(depth / widest), widest } : undefined;
	};
	return {
		spacingAt(x, y) {
			const at = wayAt(x, y);
			if (!at) return Number.POSITIVE_INFINITY;
			const grown = generator.peakSizeAtEdge + (1 - generator.peakSizeAtEdge) * at.way;
			const patch =
				1 + generator.peakSizeVariation * noise3(x / wavelengthM, y / wavelengthM, SIZE_Z, seed);
			return Math.min(
				largestM,
				Math.max(smallestM, generator.peakSizeOfRoom * at.widest * grown * patch),
			);
		},
		standingAt(x, y) {
			const way = wayAt(x, y)?.way ?? 0;
			return generator.foothillWay > 0 ? clamp01(way / generator.foothillWay) : 1;
		},
	};
}

interface Peak {
	/** The id of the scatter point it stands at. */
	id: string;
	x: number;
	y: number;
	/** How far its slopes run before reaching its foot. */
	reachM: number;
	/** How high its size lets it stand, as a share of the tallest peaks. */
	height: number;
	/** How much of that height it reaches: some peaks stand lower, alone and in groups. */
	top: number;
	/** How cut its faces are, as a share of what the ground around allows: foothills are rounder. */
	cut: number;
	/** Its face directions: unit vectors pointing out across each face. */
	faces: Float64Array;
}

/**
 * Peaks of about one listed size, sorted into square buckets as wide as their slopes run, so
 * a point meets only those near it.
 */
class PeakBand {
	private readonly ids: readonly string[];
	private readonly x: Float64Array;
	private readonly y: Float64Array;
	private readonly reach: Float64Array;
	private readonly height: Float64Array;
	private readonly top: Float64Array;
	private readonly cut: Float64Array;
	private readonly faces: Float64Array[];
	private readonly bucketM: number;
	private readonly bucketI0: number;
	private readonly bucketJ0: number;
	private readonly bucketsWide: number;
	private readonly bucketsHigh: number;
	private readonly bucketStart: Int32Array;
	private readonly bucketed: Int32Array;

	constructor(peaks: readonly Peak[]) {
		this.ids = peaks.map((peak) => peak.id);
		this.x = Float64Array.from(peaks, (peak) => peak.x);
		this.y = Float64Array.from(peaks, (peak) => peak.y);
		this.reach = Float64Array.from(peaks, (peak) => peak.reachM);
		this.height = Float64Array.from(peaks, (peak) => peak.height);
		this.top = Float64Array.from(peaks, (peak) => peak.top);
		this.cut = Float64Array.from(peaks, (peak) => peak.cut);
		this.faces = peaks.map((peak) => peak.faces);
		let widest = 0;
		let minX = Number.POSITIVE_INFINITY;
		let minY = Number.POSITIVE_INFINITY;
		let maxX = Number.NEGATIVE_INFINITY;
		let maxY = Number.NEGATIVE_INFINITY;
		for (const peak of peaks) {
			widest = Math.max(widest, peak.reachM);
			minX = Math.min(minX, peak.x);
			maxX = Math.max(maxX, peak.x);
			minY = Math.min(minY, peak.y);
			maxY = Math.max(maxY, peak.y);
		}
		this.bucketM = widest * CORNER_REACH;
		this.bucketI0 = Math.floor(minX / this.bucketM);
		this.bucketJ0 = Math.floor(minY / this.bucketM);
		this.bucketsWide = Math.floor(maxX / this.bucketM) - this.bucketI0 + 1;
		this.bucketsHigh = Math.floor(maxY / this.bucketM) - this.bucketJ0 + 1;
		const bucketOf = (k: number) =>
			(Math.floor((this.y[k] ?? 0) / this.bucketM) - this.bucketJ0) * this.bucketsWide +
			Math.floor((this.x[k] ?? 0) / this.bucketM) -
			this.bucketI0;
		this.bucketStart = new Int32Array(this.bucketsWide * this.bucketsHigh + 1);
		for (let k = 0; k < peaks.length; k++) {
			this.bucketStart[bucketOf(k) + 1] = (this.bucketStart[bucketOf(k) + 1] ?? 0) + 1;
		}
		for (let b = 1; b < this.bucketStart.length; b++) {
			this.bucketStart[b] = (this.bucketStart[b] ?? 0) + (this.bucketStart[b - 1] ?? 0);
		}
		this.bucketed = new Int32Array(peaks.length);
		const filled = Int32Array.from(this.bucketStart);
		for (let k = 0; k < peaks.length; k++) {
			const bucket = bucketOf(k);
			this.bucketed[filled[bucket] ?? 0] = k;
			filled[bucket] = (filled[bucket] ?? 0) + 1;
		}
	}

	/**
	 * Each peak: its id, its summit, how far its foot lies from it, how high it stands, as a
	 * share of the tallest, and how far its slopes reach.
	 */
	each(
		visit: (id: string, x: number, y: number, footM: number, share: number, reachM: number) => void,
	): void {
		for (let k = 0; k < this.ids.length; k++) {
			const top = this.top[k] ?? 0;
			const reach = this.reach[k] ?? 0;
			const share = (this.height[k] ?? 0) * top;
			visit(this.ids[k] ?? '', this.x[k] ?? 0, this.y[k] ?? 0, reach * top, share, reach);
		}
	}

	/**
	 * The highest any of these peaks stands over a point, or `best` if none tops it. `facet` is
	 * how cut faces are here, and `hollow` how far slopes sag below a straight line from summit
	 * to foot: steep at the top, easing into the ground. `round` is how far a peak is a dome
	 * instead, 0 to 1: level at its summit and at its foot.
	 */
	at(x: number, y: number, facet: number, hollow: number, round: number, best: number): number {
		// A hollow slope lies below the straight one; a dome stands above it by a bounded share.
		const bulge = round > 0 ? DOME_BULGE : 1;
		const bi = Math.floor(x / this.bucketM) - this.bucketI0;
		const bj = Math.floor(y / this.bucketM) - this.bucketJ0;
		let highest = best;
		for (let j = Math.max(0, bj - 1); j <= Math.min(this.bucketsHigh - 1, bj + 1); j++) {
			for (let i = Math.max(0, bi - 1); i <= Math.min(this.bucketsWide - 1, bi + 1); i++) {
				const bucket = j * this.bucketsWide + i;
				const end = this.bucketStart[bucket + 1] ?? 0;
				for (let at = this.bucketStart[bucket] ?? 0; at < end; at++) {
					const k = this.bucketed[at] ?? 0;
					const height = this.height[k] ?? 0;
					const top = this.top[k] ?? 0;
					const reach = this.reach[k] ?? 0;
					// The peak can only stand above the highest so far within this far of its point:
					// the straight slope, raised by as much as a dome can stand above it, bounds it.
					const within = (top - highest / (height * bulge)) * reach * CORNER_REACH;
					const dx = x - (this.x[k] ?? 0);
					const dy = y - (this.y[k] ?? 0);
					const squared = dx * dx + dy * dy;
					if (within <= 0 || squared >= within * within) continue;
					const normals = this.faces[k] ?? new Float64Array();
					let across = 0;
					for (let n = 0; n + 1 < normals.length; n += 2) {
						across = Math.max(across, dx * (normals[n] ?? 0) + dy * (normals[n + 1] ?? 0));
					}
					const cut = facet * (this.cut[k] ?? 0);
					const out = Math.sqrt(squared) * (1 - cut) + across * cut;
					// From 1 at the summit to 0 at the foot.
					const up = 1 - out / (top * reach);
					if (up <= 0) continue;
					const sharp = up * (1 - hollow + hollow * up);
					const dome = up * up * (DOME_LEVEL - DOME_EASE * up);
					highest = Math.max(highest, height * top * (sharp + (dome - sharp) * round));
				}
			}
		}
		return highest;
	}
}

/**
 * How far up a plateau's side the ground stands, as the way in from its foot goes from 0 to 1:
 * a steep climb, a bench, and a second climb to the rim.
 */
function scarpUp({ benchAt, benchWidth }: TerrainGenerator, way: number): number {
	const climb = (1 - benchWidth) * HALF;
	return (
		benchAt * smoothstep(way / climb) +
		(1 - benchAt) * smoothstep((way - climb - benchWidth) / climb)
	);
}

/** The seed the terrain's peaks are scattered by. */
function peakSeedOf(frame: WorldFrame): number {
	return hashString('terrain/peaks', frame.seed);
}

/**
 * Where each patched peak first stood, by the scatter's own position for its id: a tile that
 * scatters peaks there makes its fields without it, so the patch is part of what it reads.
 */
function patchedFirsts(
	patches: PeakPatches,
	frame: WorldFrame,
): { x: number; y: number; key: string }[] {
	const seed = peakSeedOf(frame);
	return Object.keys(patches)
		.sort()
		.flatMap((id) => {
			const at = sitePosition(id, seed);
			return at ? [{ ...at, key: peakPatchKey(id, patches[id]) }] : [];
		});
}

/** The ground a grid covers, in world meters. */
function gridBounds(grid: Grid): Bounds {
	return {
		minX: grid.originI * grid.cell,
		minY: grid.originJ * grid.cell,
		maxX: (grid.originI + grid.width) * grid.cell,
		maxY: (grid.originJ + grid.height) * grid.cell,
	};
}

/** Whether a point lies within a distance of bounds, by each axis. */
function nearBounds(bounds: Bounds, x: number, y: number, byM: number): boolean {
	return (
		x >= bounds.minX - byM &&
		x < bounds.maxX + byM &&
		y >= bounds.minY - byM &&
		y < bounds.maxY + byM
	);
}

/** A peak as its place makes it, with the listed size it is sorted under; nothing where it would not stand. */
function peakOf(
	site: ScatterPoint,
	places: PeakPlaces,
	sizes: readonly PeakSize[],
	generator: TerrainGenerator,
	metersPerMm: number,
	seed: number,
): { peak: Peak; larger: number } | undefined {
	const standing = places.standingAt(site.x, site.y);
	if (standing <= 0) return undefined;
	const largestM = generator.peakSpacingMm * metersPerMm;
	const massifM = largestM * generator.massifOfSpacing;
	const spacingM = places.spacingAt(site.x, site.y);
	const { larger, toNext } = placeInSizes(sizes, spacingM / largestM);
	const from = sizes[larger]?.heightShare ?? 1;
	const to = sizes[larger + 1]?.heightShare ?? from;
	const [lower, count, turn] = variations(site.hash, 3);
	// Neighboring peaks rise and fall together, so a range has high massifs and low passes.
	const massif = HALF + HALF * noise3(site.x / massifM, site.y / massifM, MASSIF_Z, seed);
	const faces =
		FEWEST_FACES + Math.floor((count ?? 0) * (generator.peakFacesMost - FEWEST_FACES + 1));
	const normals = new Float64Array(faces * 2);
	for (let face = 0; face < faces; face++) {
		const [cos, sin] = cosSin(((turn ?? 0) + face / faces) * FULL_TURN);
		normals[face * 2] = cos;
		normals[face * 2 + 1] = sin;
	}
	return {
		larger,
		peak: {
			id: site.id,
			x: site.x,
			y: site.y,
			reachM: spacingM * generator.peakReachOfSpacing,
			height: (from + (to - from) * toNext) * standing,
			cut: standing,
			top: (1 - generator.peakVariation * (lower ?? 0)) * (1 - generator.massifVariation * massif),
			faces: normals,
		},
	};
}

/**
 * How high one peak stands at an offset from its summit, as a share of the tallest: `facet`,
 * `hollow` and `round` say of it what `PeakBand.at` says of every peak of a band.
 */
function standingOf(
	peak: Peak,
	dx: number,
	dy: number,
	facet: number,
	hollow: number,
	round: number,
): number {
	let across = 0;
	for (let n = 0; n + 1 < peak.faces.length; n += 2) {
		across = Math.max(across, dx * (peak.faces[n] ?? 0) + dy * (peak.faces[n + 1] ?? 0));
	}
	const cut = facet * peak.cut;
	const out = Math.sqrt(dx * dx + dy * dy) * (1 - cut) + across * cut;
	const up = 1 - out / (peak.top * peak.reachM);
	if (up <= 0) return 0;
	const sharp = up * (1 - hollow + hollow * up);
	const dome = up * up * (DOME_LEVEL - DOME_EASE * up);
	return peak.height * peak.top * (sharp + (dome - sharp) * round);
}

/** Whether a peak lies under one grown past its own size, and stands lower than it: then it is buried. */
function buried(peak: Peak, growing: readonly FreePeak[]): boolean {
	for (const { peak: grown, buriesM } of growing) {
		const dx = peak.x - grown.x;
		const dy = peak.y - grown.y;
		if (dx * dx + dy * dy >= buriesM * buriesM) continue;
		if (peak.height * peak.top < grown.height * grown.top) return true;
	}
	return false;
}

/**
 * One level's peaks around a tile, as a function of position: how high they stand, as a share
 * of the tallest. Each peak is as large as its own place calls for, so sizes vary from one to
 * the next without a step. It falls away from its point along flat faces that meet in ridges,
 * like a cut stone rather than a cone, and the ground takes the tallest peak over it.
 *
 * The scatter is hierarchical: where peaks are wanted larger, the smaller ones between them
 * drop out and the rest stay where they are. A peak changed by hand is not among them: it
 * stands on its own (see `FreePeak`).
 */
class PeakField {
	private readonly bands: PeakBand[];
	private readonly hollow: number;
	/** How far the slopes of the largest peak a range makes reach. */
	private readonly largestReachM: number;

	constructor(
		tile: Grid,
		generator: TerrainGenerator,
		metersPerMm: number,
		sizes: readonly PeakSize[],
		places: PeakPlaces,
		seed: number,
		patches: PeakPatches,
		free: readonly FreePeak[],
	) {
		this.hollow = generator.peakHollow;
		const largestM = generator.peakSpacingMm * metersPerMm;
		this.largestReachM = largestM * generator.peakReachOfSpacing;
		const smallestM = largestM * (sizes.at(-1)?.sizeShare ?? 1);
		const margin = peakFootMm(generator) * metersPerMm;
		const own = gridBounds(tile);
		const bounds = {
			minX: own.minX - margin,
			minY: own.minY - margin,
			maxX: own.maxX + margin,
			maxY: own.maxY + margin,
		};
		const banded: Peak[][] = sizes.map(() => []);
		const spacingAt = (x: number, y: number) => places.spacingAt(x, y);
		const growing = free.filter(({ buriesM }) => buriesM > 0);
		for (const site of scatter(bounds, { finestSpacingM: smallestM, spacingAt, seed })) {
			if (patches[site.id]) continue;
			const made = peakOf(site, places, sizes, generator, metersPerMm, seed);
			if (!made || buried(made.peak, growing)) continue;
			banded[made.larger]?.push(made.peak);
		}
		this.bands = banded.filter((peaks) => peaks.length > 0).map((peaks) => new PeakBand(peaks));
	}

	/**
	 * The peaks whose summits stand inside bounds, each above every other peak there and above
	 * what stands on its own (`above`): those that show on the map, and that a pointer can mean.
	 * A peak several levels make is kept as large as the largest of them makes it.
	 */
	summitsIn(
		bounds: Bounds,
		above: (x: number, y: number) => number,
		out: Map<string, Summit>,
	): void {
		for (const band of this.bands) {
			band.each((id, x, y, footM, share, reachM) => {
				if (!nearBounds(bounds, x, y, 0)) return;
				if (this.at(x, y, 0, 0) > share || above(x, y) > share) return;
				const held = out.get(id);
				const mostScale = peakScaleMost(reachM, this.largestReachM);
				if (!held || held.share < share) out.set(id, { id, x, y, footM, share, mostScale });
			});
		}
	}

	/**
	 * Height at a point (already bent by the folds), as a share of the tallest peaks. `facet`
	 * is how cut the faces are here and `round` how far peaks are domes, each 0 to 1: low
	 * ground keeps round tops.
	 */
	at(x: number, y: number, facet: number, round: number): number {
		let highest = 0;
		for (const band of this.bands) highest = band.at(x, y, facet, this.hollow, round, highest);
		return highest;
	}
}

/**
 * A peak changed by hand (PLAN D102), standing on its own: made where it first stood, as large
 * as the largest of the levels there makes it, then moved, scaled and shaped as its patch says.
 * Its whole cone rises wherever it reaches on land, beyond what was painted too, with the
 * weight, the faces and the roundness its first summit gave it: so a peak grown past its range,
 * or moved out onto a plain, stands there whole.
 */
interface FreePeak {
	peak: Peak;
	/** The most it may be scaled by. */
	mostScale: number;
	/**
	 * Grown past its own size, it buries the smaller peaks whose summits lie this near it: as far
	 * as its foot has grown. Nothing for a peak its own size or smaller.
	 */
	buriesM: number;
	/** How far its foot lies from its summit, before the folds bend it. */
	footM: number;
	/** The share of its height that stands: as much as the intent at its first summit lets stand. */
	weight: number;
	/** How cut its faces are and how round its top, as the intent at its first summit makes them. */
	facet: number;
	round: number;
	shape: PeakShape | undefined;
	/** What a tile's fingerprint takes of it: everything it is made from. */
	key: string;
}

/** How round the tops of peaks are where the intent is so: as `reliefAt` makes them. */
function roundAt(generator: TerrainGenerator, intent: number): number {
	return (
		generator.peakRound *
		(1 -
			smoothstep(
				(intent - generator.peakRoundBelow) / (generator.peakSharpFrom - generator.peakRoundBelow),
			))
	);
}

/** Every peak changed by hand that the terrain still makes, standing on its own, in the order of their ids. */
function freePeaks(patches: PeakPatches, masks: RegionMasks, input: HeightInput): FreePeak[] {
	const ids = Object.keys(patches)
		.filter((id) => patches[id] && !patches[id]?.removed)
		.sort();
	if (ids.length === 0) return [];
	const { generator, frame, metersPerMm } = input;
	const sizes = peakSizes(generator);
	const seed = peakSeedOf(frame);
	const edgeSeed = hashString('terrain/edge', frame.seed);
	const smallestM = generator.peakSpacingMm * metersPerMm * (sizes.at(-1)?.sizeShare ?? 1);
	// Each level that is painted, with the intent reached once inside it: its own share and every
	// lower level's.
	let reached = 0;
	const levels = masks.levels.flatMap((level) => {
		reached += level.share;
		return level.painted
			? [{ reached, places: peakPlaces(level.painted.room, generator, metersPerMm, edgeSeed) }]
			: [];
	});
	const free: FreePeak[] = [];
	for (const id of ids) {
		const patch = patches[id];
		let first: Peak | undefined;
		// A peak stands on its own as the highest class that makes it does deep inside its range:
		// a mountain stays a mountain, a hill a hill, wherever it first stood. It is as large as
		// the largest of them makes it.
		let intent = 0;
		for (const { reached: inside, places } of levels) {
			const spacingAt = (x: number, y: number) => places.spacingAt(x, y);
			const site = siteOf(id, { finestSpacingM: smallestM, spacingAt, seed });
			const made = site && peakOf(site, places, sizes, generator, metersPerMm, seed);
			if (!made) continue;
			intent = inside;
			if (!first || made.peak.height * made.peak.top > first.height * first.top) first = made.peak;
		}
		if (!first) continue;
		const round = roundAt(generator, intent);
		const largestReachM = generator.peakSpacingMm * metersPerMm * generator.peakReachOfSpacing;
		const mostScale = peakScaleMost(first.reachM, largestReachM);
		const scale = Math.min(mostScale, peakScaleOf(patch));
		const offset = peakOffsetOf(patch);
		const peak: Peak = {
			...first,
			x: first.x + (offset?.x ?? 0),
			y: first.y + (offset?.y ?? 0),
			reachM: first.reachM * scale,
			// No peak stands taller than the tallest: one set larger than that grows wider alone.
			height: Math.min(1, first.height * scale),
		};
		const weight = intent * intent;
		const facet = generator.peakFacet * intent * (1 - round);
		const shapeId = patch?.shape;
		const footM = peak.reachM * peak.top;
		free.push({
			peak,
			mostScale,
			buriesM: Math.max(0, footM - first.reachM * first.top),
			footM,
			weight,
			facet,
			round,
			shape: peakShapeOf(patch),
			key: JSON.stringify([
				id,
				Math.max(0, peak.reachM - first.reachM),
				peak.x,
				peak.y,
				peak.reachM,
				peak.height,
				peak.top,
				peak.cut,
				weight,
				facet,
				round,
				shapeId ?? null,
			]),
		});
	}
	return free;
}

/** Whether two masks of one size hold the very same cells. */
function sameCells(one: Uint8Array, other: Uint8Array): boolean {
	const a = maskWords(one);
	const b = maskWords(other);
	for (let w = 0; w < a.length; w++) if (a[w] !== b[w]) return false;
	return true;
}

/**
 * Adds to `cells` those that match `beside` and lie within `withinM` of `from`. Depth is measured
 * to the edge of a mask, so joining the ground next to an area removes its edge on that side.
 */
function joinedBeside(
	window: Grid,
	cells: Uint8Array,
	from: Uint8Array,
	beside: (cell: number) => boolean,
	withinM: number,
): Uint8Array {
	const away = depthInside(
		window,
		from.map((cell) => 1 - cell),
	);
	return cells.map((cell, k) => (cell === 1 || (beside(k) && (away[k] ?? 0) <= withinM) ? 1 : 0));
}

/** A painted area in a tile's window. */
interface WindowZone {
	cells: Uint8Array;
	depth: Float64Array;
	/** See `roomAround`. */
	room: Float64Array;
}

/** An area of low ground in a tile's window. `depth` is how far a cell lies from its edge with the plain. */
interface LowZone extends WindowZone {
	/** How far each cell outside the area lies from it, in meters. */
	away: Float64Array;
}

/** A block of a region's coarse cells: columns and rows from the first up to the last. */
interface CoarseCells {
	fromI: number;
	toI: number;
	fromJ: number;
	toJ: number;
}

/** The coarse cells a tile reads the room of what is painted from: see `roomReachCells`. */
function roomCellsAround(
	grid: Grid,
	generator: TerrainGenerator,
	ti: number,
	tj: number,
): CoarseCells {
	const reach = roomReachCells(generator);
	const per = generator.coarseCells;
	const first = (tile: number, origin: number, count: number) =>
		Math.max(0, Math.min(count, Math.floor((tile * T - reach - origin) / per)));
	const last = (tile: number, origin: number, count: number) =>
		Math.max(0, Math.min(count, Math.ceil(((tile + 1) * T + reach - origin) / per)));
	return {
		fromI: first(ti, grid.originI, grid.width / per),
		toI: last(ti, grid.originI, grid.width / per),
		fromJ: first(tj, grid.originJ, grid.height / per),
		toJ: last(tj, grid.originJ, grid.height / per),
	};
}

/** Whether two room fields of one region are the very same over a block of its coarse cells. */
function sameRoom(one: RoomField, other: RoomField, cells: CoarseCells): boolean {
	for (let j = cells.fromJ; j < cells.toJ; j++) {
		for (let k = j * one.grid.width + cells.fromI; k < j * one.grid.width + cells.toI; k++) {
			if (one.depth[k] !== other.depth[k] || one.widest[k] !== other.widest[k]) return false;
		}
	}
	return true;
}

/** How far beyond the shore the coast is read: the land's rise inland, the water's reach out to sea. */
function coastReachCells(generator: TerrainGenerator): number {
	return Math.ceil(Math.max(generator.landRiseMm, generator.offshoreMm) / generator.cellMm);
}

/**
 * One tile's heights and shore distances, or nothing when the tile is open water: all of it
 * farther from land than water is tracked.
 */
function computeTile(
	ti: number,
	tj: number,
	window: Grid,
	masks: RegionMasks,
	input: HeightInput,
	coastline: () => SegmentIndex,
	patches: PeakPatches,
	free: readonly FreePeak[],
): HeightTile | undefined {
	const { generator, frame, metersPerMm } = input;
	const pad = (window.width - T) / 2;
	const riseM = generator.landRiseMm * metersPerMm;
	const shoreBankM = generator.bankMm * metersPerMm;
	const offshoreCells = generator.offshoreMm / generator.cellMm;
	// The coast is read in a window just wide enough for its reach; relief needs more.
	const coastPad = Math.min(pad, coastReachCells(generator) + PAD_EXTRA_CELLS);
	const coastWindow: Grid = {
		cell: window.cell,
		originI: ti * T - coastPad,
		originJ: tj * T - coastPad,
		width: T + coastPad * 2,
		height: T + coastPad * 2,
	};
	// A window entirely on land is everywhere far inland; a level absent from it adds nothing.
	const landWindow = cropGrid(masks.grid, masks.land.mask, coastWindow);
	if (!landWindow.includes(1)) return undefined;
	const coast = landWindow.includes(0) ? signedDistance(coastWindow, landWindow) : undefined;
	const exactWithinM = (EXACT_SHORE_CELLS + SHORE_BLEND_CELLS) * window.cell;
	/** Signed distance to the shore in meters at a cell of the tile: positive on land. */
	const shoreAt = (li: number, lj: number, x: number, y: number): number => {
		if (!coast) return riseM;
		const raster = coast[(lj + coastPad) * coastWindow.width + li + coastPad] ?? 0;
		const off = Math.abs(raster);
		if (off >= exactWithinM) return raster;
		const exact = coastline().distance(x, y, exactWithinM + window.cell);
		const eased = smoothstep((off / window.cell - EXACT_SHORE_CELLS) / SHORE_BLEND_CELLS);
		return Math.sign(raster) * (exact + (off - exact) * eased);
	};
	const zoneOver = (cells: Uint8Array): WindowZone => {
		const depth = depthInside(window, cells);
		return { cells, depth, room: roomAround(window, depth, ROOM_CELLS) };
	};
	const tables = masks.tables.map(({ painted }) => {
		const cells = painted && cropGrid(masks.grid, painted.mask, window);
		return cells?.includes(1) ? zoneOver(cells) : undefined;
	});
	/** The distance over which an edge shapes the ground inside it. */
	const besideM = edgeDepthCells(generator) * window.cell;
	/**
	 * How far inside an area each cell lies. An area has no edge at the foot of a plateau, so hills
	 * and low ground run right up to the cliff. On top of a plateau it keeps its edges. `open` is the
	 * area together with the ground beside it that does not count as an edge.
	 */
	const depthToScarps = (cells: Uint8Array, open: Uint8Array): Float64Array => {
		const depth = depthInside(window, open);
		let joined = open;
		for (const table of tables) {
			if (!table) continue;
			const atFoot = cells.map((cell, k) => (cell === 1 && table.cells[k] === 0 ? 1 : 0));
			if (!atFoot.includes(1)) continue;
			joined = joinedBeside(window, joined, atFoot, (k) => table.cells[k] === 1, besideM);
		}
		if (joined === open) return depth;
		const onTop = (k: number) => cells[k] === 1 && tables.some((table) => table?.cells[k] === 1);
		return depthInside(window, joined).map((inside, k) => (onTop(k) ? (depth[k] ?? 0) : inside));
	};
	// Levels that cover the very same ground around the tile share everything worked out from
	// it: a lower class with nothing of its own painted here, as a range with no hills beside it.
	const covered: { cells: Uint8Array; depth: Float64Array }[] = [];
	const around = masks.levels.map((level) => {
		const cells = level.painted && cropGrid(masks.grid, level.painted.mask, window);
		if (!cells?.includes(1)) return undefined;
		let held = covered.find((other) => sameCells(other.cells, cells));
		if (!held) {
			held = { cells, depth: depthToScarps(cells, cells) };
			covered.push(held);
		}
		return held;
	});
	/** The lowest level here. It covers all the relief, so its depth gives the room for every level. */
	const widest = around.find((zone) => zone !== undefined);
	const lowlandWavelengthM = generator.lowlandWavelengthMm * metersPerMm;
	const hillWavelengthM = generator.hillWavelengthMm * metersPerMm;
	const lowlandSeed = hashString('terrain/lowland', frame.seed);
	const hillSeed = hashString('terrain/hills', frame.seed);
	const peakSeed = peakSeedOf(frame);
	const relief = covered.length > 0 || free.length > 0;
	// Low ground only has an edge with the plain. It runs level into the sea or a lake, and up to the
	// foot of the hills, mountains or plateau beside it.
	const sunkZones = new Map<PaintedZone, LowZone | undefined>();
	const sunkIn = (painted: PaintedZone | undefined): LowZone | undefined => {
		if (!painted) return undefined;
		// Two steps, or a step and the marshes, often cover the same area and share one zone.
		if (sunkZones.has(painted)) return sunkZones.get(painted);
		const cells = cropGrid(masks.grid, painted.mask, window);
		let zone: LowZone | undefined;
		if (cells.includes(1)) {
			const landOf = cropGrid(masks.grid, masks.land.mask, window);
			const open = cells.map((cell, k) =>
				cell === 1 || landOf[k] === 0 || widest?.cells[k] === 1 ? 1 : 0,
			);
			const depth = depthToScarps(cells, open);
			zone = {
				cells,
				depth,
				room: roomAround(
					window,
					depth.map((inside, k) => (cells[k] === 1 ? inside : 0)),
					ROOM_CELLS,
				),
				away: depthInside(
					window,
					cells.map((cell) => 1 - cell),
				),
			};
		}
		sunkZones.set(painted, zone);
		return zone;
	};
	const sunk = masks.basins.map(({ painted }) => sunkIn(painted));
	const marshland = sunkIn(masks.marsh);
	const sizes = peakSizes(generator);
	const edgeRampM = generator.edgeRampMm * metersPerMm;
	const easeM = generator.easeMm * metersPerMm;
	/** The length of a slow change in an area with this much room. */
	const easeWithin = (roomM: number) => Math.min(easeM, roomM * EASE_OF_ROOM);
	/** How far each level has let the ground in at the cell in hand, 0 to 1. */
	const entered = new Float64Array(masks.levels.length);
	/**
	 * How far rolling ground has changed there to that level's or a higher one's, 0 to 1. The last
	 * value stands for a level above the highest and is always 0.
	 */
	const settled = new Float64Array(masks.levels.length + 1);
	// Room: how deep relief runs near a point, as far as it matters for telling thin from wide.
	const room = widest && roomAround(window, widest.depth, ROOM_CELLS);
	const edgeSeed = hashString('terrain/edge', frame.seed);
	// A level's peaks are built when the tile first needs them, once for all levels with the
	// same room as far as the tile reads it.
	const fields = new Map<RoomField, PeakField>();
	const sized = roomCellsAround(masks.grid, generator, ti, tj);
	const peaksOf = (room: RoomField): PeakField => {
		let field = fields.get(room);
		if (!field) {
			for (const [other, built] of fields) {
				if (sameRoom(room, other, sized)) field = built;
			}
			field ??= new PeakField(
				{ cell: window.cell, originI: ti * T, originJ: tj * T, width: T, height: T },
				generator,
				metersPerMm,
				sizes,
				peakPlaces(room, generator, metersPerMm, edgeSeed),
				peakSeed,
				patches,
				free,
			);
			fields.set(room, field);
		}
		return field;
	};
	const foldM = generator.peakSpacingMm * metersPerMm * generator.foldOfSpacing;
	/**
	 * How high the peaks that stand on their own stand at a point (bent by the folds), as a share
	 * of the tallest: `weighted` by what their first summits let stand, as the ground takes them,
	 * or by their own heights alone, as a field's summit is weighed against them.
	 */
	const freeAt = (x: number, y: number, weighted: boolean): number => {
		let highest = 0;
		for (const { peak, footM, weight, facet, round, shape } of free) {
			const dx = x - peak.x;
			const dy = y - peak.y;
			const standing = shape
				? shape.at(
						Math.sqrt(dx * dx + dy * dy),
						{ footM, share: peak.height * peak.top },
						generator,
					)
				: standingOf(peak, dx, dy, facet, generator.peakHollow, round);
			highest = Math.max(highest, weighted ? weight * standing : standing);
		}
		return highest;
	};
	const foldWavelengthM = generator.peakSpacingMm * metersPerMm * generator.foldWavelengthOfSpacing;
	/**
	 * The height relief adds at a cell of the window: rolling ground, and each level's peaks.
	 * `climbed` is how far up a plateau's scarp the cell is. Relief from the foot of the scarp fades
	 * out on the way up.
	 */
	const reliefAt = (k: number, x: number, y: number, climbed: number): number => {
		// The ground rises from each level's edge over a ramp no longer than the room allows.
		// Away from any relief there is no room, and nothing to work out but the peaks that
		// stand on their own.
		const roomM = room?.[k] ?? 0;
		const widening = (WIDE_RAMP_OF_ROOM - RAMP_OF_ROOM) * (roomM / (ROOM_CELLS * window.cell));
		const rampM = Math.min(edgeRampM, roomM * (RAMP_OF_ROOM + widening));
		if (rampM <= 0 && free.length === 0) return 0;
		let intent = 0;
		if (rampM > 0) {
			const fromM = generator.peakStartOfRamp * rampM;
			const easedM = easeWithin(roomM);
			masks.levels.forEach((level, index) => {
				const zone = around[index];
				const depth = zone?.depth[k] ?? 0;
				const stays = zone?.cells[k] === 0 ? 1 - climbed : 1;
				const inM = Math.max(0, depth - fromM);
				const within = smoothstep(inM / (rampM - fromM)) * stays;
				entered[index] = within;
				settled[index] = smoothstep(inM / (easedM - fromM)) * stays;
				intent += level.share * within;
			});
		}
		// `intent` is how far inside relief the point is at all, by its class's level.
		if (intent <= 0 && free.length === 0) return 0;
		// The slopes of every peak are bent by one slow noise, so no face is quite flat.
		const u = x / foldWavelengthM;
		const v = y / foldWavelengthM;
		const bentX = x + foldM * noise3(u, v, FOLD_Z, peakSeed);
		const bentY = y + foldM * noise3(u, v, FOLD_Z + FOLD_AXIS_OFFSET, peakSeed);
		const alone = freeAt(bentX, bentY, true);
		if (intent <= 0) return generator.peakM * alone;
		// Low ground keeps round tops: hills are domes, and a range's peaks sharpen as it rises.
		const round = roundAt(generator, intent);
		// Each level raises its own peaks, by the square of the intent it reaches.
		let peaks = 0;
		// A range never stands lower than the hills it rises out of. Its peaks are pointed, and near
		// its edge they are lower than the domes of those hills.
		let beneath = 0;
		// Rolling ground belongs to the level of hills, and fades out where a higher level takes over.
		// If it followed the intent, it would form a ring around every range, because the intent
		// rises through the value of hills at the edge of a range.
		let rolling = 0;
		let before = 0;
		let lastField: PeakField | undefined;
		let lastHeight = 0;
		masks.levels.forEach((level, index) => {
			const reached = before + level.share;
			const within = entered[index] ?? 0;
			const own = (settled[index] ?? 0) - (settled[index + 1] ?? 0);
			rolling += own * (1 - reached * reached) * reached;
			if (level.painted && within > 0) {
				const field = peaksOf(level.painted.room);
				if (field !== lastField) {
					lastField = field;
					lastHeight = field.at(bentX, bentY, generator.peakFacet * intent * (1 - round), round);
				}
				const share = (reached * reached - before * before) * within;
				peaks += share * lastHeight;
				// If both levels have the same field, the higher level's peaks are always taller.
				const above = masks.levels[index + 1]?.painted;
				if (above && intent > reached && peaksOf(above.room) !== field) {
					const ownRound = roundAt(generator, reached);
					const facet = generator.peakFacet * reached * (1 - ownRound);
					beneath += share * field.at(bentX, bentY, facet, ownRound);
				}
			}
			before = reached;
		});
		const roll = HALF + HALF * noise3(x / hillWavelengthM, y / hillWavelengthM, HILL_Z, hillSeed);
		return rolling * generator.hillM * roll + generator.peakM * Math.max(peaks, beneath, alone);
	};
	/**
	 * How far a cell of the window has the look of low ground, 0 to 1. The look comes in from the
	 * edge with the plain, and fades out over the water or the slope beside the area.
	 */
	const withinSunk = (zone: LowZone | undefined, k: number): number => {
		const depth = zone?.depth[k] ?? 0;
		const rampM = Math.min(edgeRampM, (zone?.room[k] ?? 0) * RAMP_OF_ROOM);
		const fromM = generator.peakStartOfRamp * rampM;
		if (rampM <= 0 || depth <= fromM) return 0;
		const within = smoothstep((depth - fromM) / (rampM - fromM));
		return zone?.cells[k] === 1 ? within : within * (1 - smoothstep((zone?.away[k] ?? 0) / rampM));
	};
	/**
	 * How far down the slope of low ground a cell of the window lies, 0 to 1. The slope starts at the
	 * edge with the plain. Under the hills beside low ground it rises again, and under a plateau it
	 * ends at the cliff.
	 */
	const slopeOf = (zone: LowZone | undefined, k: number, climbed: number): number => {
		const depth = zone?.depth[k] ?? 0;
		const easedM = easeWithin(zone?.room[k] ?? 0);
		if (depth <= 0 || easedM <= 0) return 0;
		const down = smoothstep(depth / easedM);
		if (zone?.cells[k] === 1) return down;
		return down * (1 - climbed) * (1 - smoothstep((zone?.away[k] ?? 0) / easeM));
	};
	/** How far into low ground and into a marsh a cell of the window lies. The slopes beside a marsh hold no water. */
	const basinAt = (k: number, onLand: boolean): { low: number; marsh: number } => {
		const low = withinSunk(sunk[0], k);
		const dry = onLand && marshland?.cells[k] !== 1;
		return { low, marsh: dry ? 0 : withinSunk(marshland, k) };
	};
	/**
	 * How far low ground lowers a cell of the window, 0 to 1, and by how many meters. A narrow strip
	 * is only a shallow dip.
	 */
	const letDownAt = (k: number, climbed: number): { down: number; dropM: number } => {
		const down = slopeOf(sunk[0], k, climbed);
		let dropM = 0;
		masks.basins.forEach((step, index) => {
			const zone = sunk[index];
			const share = easeWithin(zone?.room[k] ?? 0) / easeM;
			dropM += step.dropM * share * (zone === sunk[0] ? down : slopeOf(zone, k, climbed));
		});
		return { down, dropM };
	};
	const scarpM = generator.scarpMm * metersPerMm;
	const gullyM = generator.gullyMm * metersPerMm;
	const gullyWavelengthM = generator.gullyWavelengthMm * metersPerMm;
	const gullySeed = hashString('terrain/gully', frame.seed);
	/** How far the scarp stands back at a point, 0 on a buttress to 1 in a gully: gullies are narrow, and cut finer inside. */
	const gullyAt = (x: number, y: number): number => {
		const u = x / gullyWavelengthM;
		const v = y / gullyWavelengthM;
		const broad = 1 - Math.abs(noise3(u, v, GULLY_Z, gullySeed));
		const fine = 1 - Math.abs(noise3(u * GULLY_FINER, v * GULLY_FINER, GULLY_Z, gullySeed + 1));
		const finer = generator.gullyFinerShare;
		return (1 - finer) * broad * broad + finer * fine * fine;
	};
	/** How far up a plateau's scarp a cell of the window is, from 0 at the foot to 1 on top, and its lift in meters. */
	const tableAt = (k: number, x: number, y: number): { climbed: number; raisedM: number } => {
		let climbed = 0;
		let raisedM = 0;
		masks.tables.forEach((table, index) => {
			const zone = tables[index];
			const depth = zone?.depth[k] ?? 0;
			// A thin stroke has room for less of a scarp, and still reaches its top.
			const roomM = (zone?.room[k] ?? 0) * RAMP_OF_ROOM;
			if (depth <= 0 || roomM <= 0) return;
			const fits = Math.min(1, roomM / (scarpM + gullyM));
			const way = clamp01((depth - gullyM * fits * gullyAt(x, y)) / (scarpM * fits));
			const up = scarpUp(generator, way);
			climbed = Math.max(climbed, up);
			raisedM = Math.max(raisedM, table.raiseM * up);
		});
		return { climbed, raisedM };
	};
	const raised = tables.some((zone) => zone !== undefined) ? new Float32Array(T * T) : undefined;
	const heights = new Float32Array(T * T);
	const inland = new Float32Array(T * T);
	const lows = sunk[0] ? new Float32Array(T * T) : undefined;
	const marshes = marshland ? new Float32Array(T * T) : undefined;
	let nearShore = false;
	for (let lj = 0; lj < T; lj++) {
		for (let li = 0; li < T; li++) {
			const k = (lj + pad) * window.width + li + pad;
			const cell = lj * T + li;
			const x = (window.originI + li + pad + HALF) * window.cell;
			const y = (window.originJ + lj + pad + HALF) * window.cell;
			const toCoast = shoreAt(li, lj, x, y);
			const cells = toCoast / window.cell;
			inland[cell] = Math.min(INLAND_LIMIT_CELLS, Math.max(-offshoreCells, cells));
			if (cells > -offshoreCells) nearShore = true;
			if (toCoast <= 0) {
				// Water beside low ground is as low: its tone reaches the very shore.
				if (lows) {
					const { low, marsh } = basinAt(k, false);
					lows[cell] = low;
					if (marshes) marshes[cell] = marsh;
				}
				continue;
			}
			const swell = noise3(x / lowlandWavelengthM, y / lowlandWavelengthM, LOWLAND_Z, lowlandSeed);
			const bank = generator.bankM * smoothstep(toCoast / shoreBankM);
			const rise =
				smoothstep(toCoast / riseM) * (generator.landRiseM + generator.lowlandNoiseM * swell);
			let height = bank + rise;
			const table = raised && tableAt(k, x, y);
			const reliefM = relief ? reliefAt(k, x, y, table?.climbed ?? 0) : 0;
			height += reliefM;
			if (raised && table) {
				// What stands on a plateau is lifted with it, the tallest least: nothing stands taller
				// than the tallest peak.
				const liftedM = table.raisedM * (1 - Math.min(1, reliefM / generator.peakM));
				height += liftedM;
				raised[cell] = liftedM;
			}
			if (lows) {
				const { low, marsh } = basinAt(k, true);
				if (marshes) marshes[cell] = marsh;
				lows[cell] = low;
				const { down, dropM } = letDownAt(k, table?.climbed ?? 0);
				if (down > 0) {
					// Low ground lies lower all over, and near the water has no bank: the shore's
					// step is taken out of it, less and less as the land rises inland. It keeps a
					// little of that rise, so it never sinks to the water's level.
					const bankM = down * (1 - smoothstep(toCoast / riseM)) * bank;
					height = Math.max(height - dropM - bankM, generator.basinFloor * rise);
				}
			}
			heights[cell] = Math.max(0, height);
		}
	}
	if (!nearShore) return undefined;
	const low = lows?.some((share) => share > 0) ? lows : undefined;
	const standing = new Map<string, Summit>();
	const own = {
		minX: ti * T * window.cell,
		minY: tj * T * window.cell,
		maxX: (ti + 1) * T * window.cell,
		maxY: (tj + 1) * T * window.cell,
	};
	const above = (x: number, y: number) => freeAt(x, y, false);
	for (const field of new Set(fields.values())) field.summitsIn(own, above, standing);

	const summits = [...standing.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
	const held = {
		heights,
		inland,
		...(low ? { low } : {}),
		...(marshes?.some((share) => share > 0) ? { marsh: marshes } : {}),
		...(raised?.some((liftedM) => liftedM > 0) ? { raised } : {}),
		...(summits.length > 0 ? { summits } : {}),
	};
	return { ti, tj, fingerprint: tileDigest(ti, tj, held), ...held };
}

/** A digest of everything a tile at a place holds. */
function tileDigest(
	ti: number,
	tj: number,
	{
		heights,
		inland,
		low,
		marsh,
		raised,
		summits = [],
	}: Omit<HeightTile, 'ti' | 'tj' | 'fingerprint'>,
): string {
	const digest = new ContentDigest()
		.add(ti)
		.add(tj)
		.addField(heights)
		.addField(inland)
		.addField(low)
		.addField(marsh)
		.addField(raised)
		.add(summits.length);
	for (const { id, x, y, footM, share, mostScale } of summits) {
		digest
			.addString(id)
			.addNumber(x)
			.addNumber(y)
			.addNumber(footM)
			.addNumber(share)
			.addNumber(mostScale);
	}
	return digest.digest();
}

const CELLS_PER_WORD = 4;

/** The side of a block in cells: a whole number of coarse cells, however coarse those are. */
function blockCellsOf(generator: TerrainGenerator): number {
	return Math.max(BLOCK_CELLS, generator.coarseCells);
}

function emptyBlocks(grid: Grid, blockCells: number): Blocks {
	const count = (grid.width / blockCells) * (grid.height / blockCells);
	return { a: new Int32Array(count), b: new Int32Array(count), any: new Uint8Array(count) };
}

/**
 * A mask's cells block by block, read four cells to a 32-bit word: two plain
 * multiply-and-mix streams, since a whole mask is read whenever its outline changes. Most
 * blocks of a region hold nothing: those are told from the coarse mask, a few cells to a
 * block, without reading their own.
 */
function maskBlocks(
	grid: Grid,
	mask: Uint8Array,
	coarse: { grid: Grid; mask: Uint8Array },
	blockCells: number,
): Blocks {
	const { seedA, seedB, primeA, primeB, shift } = WORD_DIGEST;
	const blocks = emptyBlocks(grid, blockCells);
	const words = maskWords(mask);
	const rowWords = grid.width / CELLS_PER_WORD;
	const blockWords = blockCells / CELLS_PER_WORD;
	const coarsePerBlock = (blockCells * grid.cell) / coarse.grid.cell;
	const wide = grid.width / blockCells;
	for (let block = 0; block < blocks.any.length; block++) {
		const bi = block % wide;
		const bj = (block - bi) / wide;
		let held = false;
		for (let lj = 0; lj < coarsePerBlock && !held; lj++) {
			const row = (bj * coarsePerBlock + lj) * coarse.grid.width + bi * coarsePerBlock;
			for (let li = 0; li < coarsePerBlock; li++) held ||= coarse.mask[row + li] === 1;
		}
		if (!held) continue;
		let a: number = seedA;
		let b: number = seedB;
		for (let lj = 0; lj < blockCells; lj++) {
			const from = (bj * blockCells + lj) * rowWords + bi * blockWords;
			for (let w = 0; w < blockWords; w++) {
				const word = words[from + w] ?? 0;
				a = Math.imul(a ^ word, primeA);
				b = Math.imul(b + word, primeB);
				b ^= b >>> shift;
			}
		}
		blocks.a[block] = a;
		blocks.b[block] = b;
		blocks.any[block] = 1;
	}
	return blocks;
}

/**
 * A room field block by block, to the meter, wherever it is read: at points on what is
 * painted and up to `beyondCells` of the heightfield's cells past its edge, between the
 * coarse cells around each. What the field holds farther out sizes nothing, and is left out,
 * so relief painted near other relief changes only the tiles whose peaks it does resize.
 */
function roomBlocks(
	grid: Grid,
	{ grid: coarse, depth, widest }: RoomField,
	blockCells: number,
	beyondCells: number,
): Blocks {
	const { seedA, seedB, primeA, primeB, shift } = WORD_DIGEST;
	const blocks = emptyBlocks(grid, blockCells);
	const coarsePerBlock = (blockCells * grid.cell) / coarse.cell;
	const wide = grid.width / blockCells;
	const readWithin = Math.ceil((beyondCells * grid.cell) / coarse.cell) + 1;
	const painted = localMax(coarse, depth, readWithin);
	for (let block = 0; block < blocks.any.length; block++) {
		const bi = block % wide;
		const bj = (block - bi) / wide;
		let a: number = seedA;
		let b: number = seedB;
		let held = false;
		for (let lj = 0; lj < coarsePerBlock; lj++) {
			const row = (bj * coarsePerBlock + lj) * coarse.width + bi * coarsePerBlock;
			for (let li = 0; li < coarsePerBlock; li++) {
				const read = (painted[row + li] ?? 0) > 0;
				const reaches = read ? Math.round(widest[row + li] ?? 0) : 0;
				const deep = read ? Math.round(depth[row + li] ?? 0) : 0;
				held ||= read;
				a = Math.imul(a ^ reaches, primeA);
				b = Math.imul(b + deep, primeB);
				b ^= b >>> shift;
			}
		}
		if (!held) continue;
		blocks.a[block] = a;
		blocks.b[block] = b;
		blocks.any[block] = 1;
	}
	return blocks;
}

function regionMask(
	grid: Grid,
	mask: Uint8Array,
	rows: Rows,
	generator: TerrainGenerator,
): RegionMask {
	const coarse = coarsen(grid, mask, generator.coarseCells, rows);
	return { mask, coarse, blocks: maskBlocks(grid, mask, coarse, blockCellsOf(generator)) };
}

/**
 * A zone over the region. Its room is read on what is painted, and for `beyondCells` past
 * its edge: none for relief that rises, and as far as water counts as low ground beside a
 * basin.
 */
function paintedZone(
	grid: Grid,
	mask: Uint8Array,
	rows: Rows,
	beyondCells: number,
	generator: TerrainGenerator,
	metersPerMm: number,
): PaintedZone {
	const region = regionMask(grid, mask, rows, generator);
	const room = roomField(region.coarse, generator, metersPerMm);
	const blockCells = blockCellsOf(generator);
	return { ...region, room, roomBlocks: roomBlocks(grid, room, blockCells, beyondCells) };
}

/** A square of blocks around a tile: its first block each way, and how many it is across. */
interface BlockSpan {
	i: number;
	j: number;
	across: number;
}

/** The blocks of a region within `ring` blocks of a tile, the tile's own among them. */
function blocksAround(
	grid: Grid,
	blockCells: number,
	ti: number,
	tj: number,
	ring: number,
): BlockSpan {
	return {
		i: (ti * T - grid.originI) / blockCells - ring,
		j: (tj * T - grid.originJ) / blockCells - ring,
		across: T / blockCells + ring * 2,
	};
}

/** Whether a field holds anything in a span of blocks. Beyond the region nothing is painted. */
function heldIn(blocks: Blocks, wide: number, span: BlockSpan): boolean {
	const high = blocks.any.length / wide;
	for (let bj = Math.max(0, span.j); bj < Math.min(high, span.j + span.across); bj++) {
		for (let bi = Math.max(0, span.i); bi < Math.min(wide, span.i + span.across); bi++) {
			if (blocks.any[bj * wide + bi] === 1) return true;
		}
	}
	return false;
}

/** Adds what a field holds in a span of blocks to a fingerprint. */
function addBlocks(print: Fingerprint, blocks: Blocks, wide: number, span: BlockSpan): void {
	const high = blocks.any.length / wide;
	for (let bj = span.j; bj < span.j + span.across; bj++) {
		for (let bi = span.i; bi < span.i + span.across; bi++) {
			const inside = bi >= 0 && bj >= 0 && bi < wide && bj < high;
			const block = bj * wide + bi;
			print.add(inside ? (blocks.a[block] ?? 0) : 0).add(inside ? (blocks.b[block] ?? 0) : 0);
		}
	}
}

/** The lowest height of the plain, inland of the shore's rise. */
export function plainFloorM(generator: TerrainGenerator): number {
	return generator.bankM + generator.landRiseM - generator.lowlandNoiseM;
}

/** The tallest the terrain can stand: bounds how far the tilted view lifts anything. */
export function maxHeightM(generator: TerrainGenerator): number {
	return (
		generator.bankM +
		generator.landRiseM +
		generator.lowlandNoiseM +
		Math.max(generator.hillM, generator.peakM)
	);
}

/**
 * Builds the zone of everything painted with any of the outlines, or nothing if all are empty.
 * `beyondCells` is how far past its edge its room is read. It defaults to the length of an edge's ramp.
 */
type ZoneOf = (
	outlines: readonly (OutlineMask | undefined)[],
	beyondCells?: number,
) => PaintedZone | undefined;

/**
 * The intent as steps, lowest class first. Each step covers everything painted at least that
 * high, so a higher class rises out of the lower ones around it, and the steps add up to the
 * class's level deep inside it. Every class of the pack takes part, painted or not, so the
 * first stroke of one class never changes the shape of another.
 */
function intentLevels(
	{ relief, frame }: HeightInput,
	grid: Grid,
	memo: PaintedMemo,
	zoneOf: ZoneOf,
): IntentLevel[] {
	const ordered = relief
		.filter(({ cls }) => cls.level > 0)
		.sort(
			(a, b) =>
				a.cls.level - b.cls.level || (a.cls.id < b.cls.id ? -1 : a.cls.id > b.cls.id ? 1 : 0),
		);
	const own = ordered.map(({ outline }) => memo.outlined(grid, outline, frame.quantumM));
	return ordered.map(({ cls }, index) => {
		// A level with nothing of its own painted covers the very ground of the level above: the
		// two share one mask, and one room.
		const painted = zoneOf(own.slice(index), 0);
		return {
			share: cls.level - (ordered[index - 1]?.cls.level ?? 0),
			...(painted ? { painted } : {}),
		};
	});
}

/**
 * Low ground as steps, shallowest class first. Like the levels of relief, each step covers every
 * area at least that deep. A marsh and a lowland that share an edge are therefore one basin, with
 * no ridge between them. Unpainted classes are included, so the first stroke of one class never
 * changes the shape of another.
 */
function basinSteps({ relief, frame }: HeightInput, grid: Grid, memo: PaintedMemo, zoneOf: ZoneOf) {
	const ordered = relief
		.flatMap(({ cls, outline }) => (cls.basinM ? [{ id: cls.id, dropM: cls.basinM, outline }] : []))
		.sort((a, b) => a.dropM - b.dropM || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
	const own = ordered.map(({ outline }) => memo.outlined(grid, outline, frame.quantumM));
	return ordered.map(({ dropM }, index): BasinStep => {
		const painted = zoneOf(own.slice(index));
		return {
			dropM: dropM - (ordered[index - 1]?.dropM ?? 0),
			...(painted ? { painted } : {}),
		};
	});
}

/** Every area painted with a class that holds water. */
function marshZone(
	{ relief, frame }: HeightInput,
	grid: Grid,
	memo: PaintedMemo,
	zoneOf: ZoneOf,
): PaintedZone | undefined {
	return zoneOf(
		relief.map(({ cls, outline }) =>
			cls.basinM && cls.holdsWater ? memo.outlined(grid, outline, frame.quantumM) : undefined,
		),
	);
}

/** The classes that lift the ground to a flat top, each with the ground it holds up under relief painted over it. */
function tablesOf({ relief, frame }: HeightInput, grid: Grid, memo: PaintedMemo, zoneOf: ZoneOf) {
	return relief.flatMap(({ cls, outline, under = [] }): Table[] => {
		if (!cls.tableM) return [];
		const painted = zoneOf(
			[outline, under].map((paths) => memo.outlined(grid, paths, frame.quantumM)),
		);
		return [{ raiseM: cls.tableM, ...(painted ? { painted } : {}) }];
	});
}

/**
 * How far beyond its own edge a painted stroke can change a tile: land as far as it rises
 * inland and its water is tracked out to sea, relief as far as it changes the room of relief
 * beside it.
 */
export function heightReachM(generator: TerrainGenerator, metersPerMm: number): number {
	return (
		Math.max(generator.landRiseMm, generator.offshoreMm, ROOM_CELLS * generator.cellMm) *
		metersPerMm
	);
}

/**
 * How far beyond itself a tile reads the room of what is painted, in cells: its peaks stand
 * up to a foot beyond it, and the room at a point is read between the coarse cells around it.
 */
function roomReachCells(generator: TerrainGenerator): number {
	return Math.ceil(peakFootMm(generator) / generator.cellMm) + generator.coarseCells;
}

/**
 * How deep inside a painted edge the ground can still be changing, in cells: as far as its ramp
 * runs, or the lie of the land eases. (How large peaks grow is read from the region's coarse
 * fields, not from a tile's own window.)
 */
function edgeDepthCells(generator: TerrainGenerator): number {
	return Math.ceil(Math.max(generator.edgeRampMm, generator.easeMm) / generator.cellMm);
}

export function heightfield(input: HeightInput, cache: HeightCache): Heights {
	const { land, relief, generator, frame, metersPerMm } = input;
	const cellM = generator.cellMm * metersPerMm;
	const offshoreCells = generator.offshoreMm / generator.cellMm;
	const tiles = new Map<string, HeightTile>();
	if (land.length === 0) {
		cache.tiles.clear();
		cache.readBy.clear();
		cache.open.clear();
		cache.painted.clear();
		cache.last = undefined;
		cache.coast = undefined;
		cache.sea.last = undefined;
		return { cellM, offshoreCells, tiles };
	}
	// A cell's depth depends on the ground within an edge's reach, and whether that ground counts as
	// part of the area depends on cells within the same reach of it.
	const padCells =
		Math.max(coastReachCells(generator), edgeDepthCells(generator) * 2, roomPadCells(ROOM_CELLS)) +
		PAD_EXTRA_CELLS;
	const reachTiles = Math.ceil(padCells / T);
	const key = JSON.stringify({
		generator,
		frame,
		metersPerMm,
		classes: relief.map(({ cls }) => cls),
	});
	// Most derives change nothing the heights read: then the last result stands as it is.
	// The key is long: tiles are fingerprinted with its digest, worked out once.
	const keyDigest = new Fingerprint().addString(key).digest();
	const inputs = new Fingerprint().addString(key).addString(pathsDigest(land));
	for (const { outline, under = [] } of relief) {
		inputs.addString(pathsDigest(outline)).addString(pathsDigest(under));
	}
	const patches = input.peaks ?? NO_PEAK_PATCHES;
	inputs.addString(peakPatchesKey(patches));
	const inputsKey = inputs.digest();
	if (cache.last?.inputs === inputsKey) return cache.last.heights;

	const tileM = cellM * T;
	const bounds = getBoundsPaths(land);
	const first = {
		ti: Math.floor((bounds.left * frame.quantumM) / tileM),
		tj: Math.floor((bounds.top * frame.quantumM) / tileM),
	};
	const last = {
		ti: Math.floor((bounds.right * frame.quantumM) / tileM),
		tj: Math.floor((bounds.bottom * frame.quantumM) / tileM),
	};
	// Tiles are kept up to `reachTiles` beyond the land, and each reads that far beyond itself.
	const margin = reachTiles * 2;
	const grid: Grid = {
		cell: cellM,
		originI: (first.ti - margin) * T,
		originJ: (first.tj - margin) * T,
		width: (last.ti - first.ti + 1 + margin * 2) * T,
		height: (last.tj - first.tj + 1 + margin * 2) * T,
	};
	cache.painted.begin(`${key}:${grid.originI},${grid.originJ},${grid.width},${grid.height}`);
	const zoneOf: ZoneOf = (outlines, beyondCells = edgeDepthCells(generator)) => {
		const painted = outlines.filter((outline) => outline !== undefined);
		if (painted.length === 0) return undefined;
		return cache.painted.zone(grid, painted, beyondCells, (mask, rows, beyond) =>
			paintedZone(grid, mask, rows, beyond, generator, metersPerMm),
		);
	};
	const marsh = marshZone(input, grid, cache.painted, zoneOf);
	const masks: RegionMasks = {
		grid,
		land: cache.painted.land(grid, land, frame.quantumM, (mask, rows) =>
			regionMask(grid, mask, rows, generator),
		),
		levels: intentLevels(input, grid, cache.painted, zoneOf),
		basins: basinSteps(input, grid, cache.painted, zoneOf),
		...(marsh ? { marsh } : {}),
		tables: tablesOf(input, grid, cache.painted, zoneOf),
	};
	cache.painted.end();
	// Every zone keeps a fixed position in this list, painted or not. The position goes into a
	// tile's key, so a plateau and a marsh with the same outline get different keys.
	const zones = [
		...masks.levels.map((level) => level.painted),
		...masks.basins.map((step) => step.painted),
		masks.marsh,
		...masks.tables.map((table) => table.painted),
	];
	const blockCells = blockCellsOf(generator);
	const blocksWide = grid.width / blockCells;
	const maskRing = Math.ceil(padCells / blockCells);
	const roomRing = Math.ceil(roomReachCells(generator) / blockCells);
	const bucketM = SHORE_BUCKET_CELLS * cellM;
	const coastline = () => {
		const { coast } = cache;
		if (coast?.land === land && coast.quantumM === frame.quantumM && coast.bucketM === bucketM) {
			return coast.index;
		}
		const index = new SegmentIndex(land, frame.quantumM, bucketM);
		cache.coast = { land, quantumM: frame.quantumM, bucketM, index };
		return index;
	};
	// A tile measures its shore from the coastline itself, as far from its cells as this.
	const shoreReadM = (EXACT_SHORE_CELLS + SHORE_BLEND_CELLS + 1) * cellM;
	const firsts = patchedFirsts(patches, frame);
	const free = freePeaks(patches, masks, input);
	const scatteredM = peakFootMm(generator) * metersPerMm;
	const foldM = generator.peakSpacingMm * metersPerMm * generator.foldOfSpacing;
	const open = new Map<string, string>();
	const readBy = new Map<string, string>();
	for (let tj = first.tj - reachTiles; tj <= last.tj + reachTiles; tj++) {
		for (let ti = first.ti - reachTiles; ti <= last.ti + reachTiles; ti++) {
			// A tile is what it reads: the land and whatever is painted, as far as its window
			// goes, and the room of what is painted near it as far as its peaks are sized by it.
			// A zone with nothing painted in the window adds nothing, so the first stroke of a
			// class leaves every tile it doesn't reach as it was.
			const read = blocksAround(grid, blockCells, ti, tj, maskRing);
			if (!heldIn(masks.land.blocks, blocksWide, read)) continue;
			const id = tileKey(ti, tj);
			const reads = new Fingerprint().addString(keyDigest).add(ti).add(tj);
			addBlocks(reads, masks.land.blocks, blocksWide, read);
			// The mask says which cells are land, not where between two of them the shore runs:
			// near the shore a tile is also the stretch of coastline it measures itself from.
			coastline().addWithin(
				reads,
				ti * tileM - shoreReadM,
				tj * tileM - shoreReadM,
				(ti + 1) * tileM + shoreReadM,
				(tj + 1) * tileM + shoreReadM,
			);
			// Relief changes a tile only if the tile holds relief, a plateau whose scarp the relief runs
			// up, or has low ground near, which runs on to its foot. Otherwise relief painted next to the
			// tile is left out of its key.
			const own = blocksAround(grid, blockCells, ti, tj, 0);
			const rises = [...masks.levels, ...masks.tables].some(
				({ painted }) => painted && heldIn(painted.blocks, blocksWide, own),
			);
			const nearLow = masks.basins.some(
				({ painted }) => painted && heldIn(painted.blocks, blocksWide, read),
			);
			zones.forEach((zone, index) => {
				if (!zone || !heldIn(zone.blocks, blocksWide, read)) return;
				if (index < masks.levels.length && !rises && !nearLow) return;
				reads.add(index + 1);
				addBlocks(reads, zone.blocks, blocksWide, read);
				const sized = blocksAround(grid, blockCells, ti, tj, roomRing);
				addBlocks(reads, zone.roomBlocks, blocksWide, sized);
			});
			const tileBounds = {
				minX: ti * tileM,
				minY: tj * tileM,
				maxX: (ti + 1) * tileM,
				maxY: (tj + 1) * tileM,
			};
			for (const first of firsts) {
				if (nearBounds(tileBounds, first.x, first.y, scatteredM)) reads.addString(first.key);
			}
			// A peak on its own reaches a tile with its slopes, or with the peaks it buries that
			// the tile scatters.
			const near = free.filter(({ peak, buriesM }) =>
				nearBounds(
					tileBounds,
					peak.x,
					peak.y,
					Math.max(peak.reachM * CORNER_REACH + foldM, buriesM + scatteredM),
				),
			);
			for (const { key } of near) reads.addString(key);
			const digest = reads.digest();
			if (cache.open.get(id) === digest) {
				open.set(id, digest);
				continue;
			}
			let tile = cache.tiles.get(id);
			if (!tile || cache.readBy.get(id) !== digest) {
				const window: Grid = {
					cell: cellM,
					originI: ti * T - padCells,
					originJ: tj * T - padCells,
					width: T + padCells * 2,
					height: T + padCells * 2,
				};
				const computed = computeTile(ti, tj, window, masks, input, coastline, patches, near);
				cache.computed += 1;
				// What it read has changed, and often not what came of it: it is then the tile it was.
				tile = computed && tile?.fingerprint === computed.fingerprint ? tile : computed;
			}
			if (tile) {
				cache.tiles.set(id, tile);
				readBy.set(id, digest);
				tiles.set(id, tile);
			} else {
				open.set(id, digest);
			}
		}
	}
	for (const id of cache.tiles.keys()) if (!tiles.has(id)) cache.tiles.delete(id);
	cache.readBy = readBy;
	cache.open = open;
	const sea = seaField(
		{ land, shores: masks.land.coarse, generator, frame, metersPerMm },
		cache.sea,
	);
	const standalone = free.map(({ peak, footM, mostScale }) => ({
		id: peak.id,
		x: peak.x,
		y: peak.y,
		footM,
		share: peak.height * peak.top,
		mostScale,
	}));
	const heights = {
		cellM,
		offshoreCells,
		tiles,
		sea,
		...(standalone.length > 0 ? { standalone } : {}),
	};
	cache.last = { inputs: inputsKey, heights };
	return heights;
}

/**
 * The peak a point of the ground means: of those that show on the map, the one whose slopes
 * stand highest there, each read as its summit's slopes run before facets and folds shape them.
 * Ties go to the lesser id. Nothing where no peak's slopes reach.
 */
export function peakAt(
	heights: Heights,
	x: number,
	y: number,
	generator: TerrainGenerator,
	metersPerMm: number,
): Summit | undefined {
	const tileM = heights.cellM * T;
	const ring = Math.ceil((peakFootMm(generator) * metersPerMm) / tileM);
	const hollow = generator.peakHollow;
	const ti = Math.floor(x / tileM);
	const tj = Math.floor(y / tileM);
	let best: Summit | undefined;
	let highest = 0;
	const weigh = (summit: Summit) => {
		const dx = x - summit.x;
		const dy = y - summit.y;
		const up = 1 - Math.sqrt(dx * dx + dy * dy) / summit.footM;
		if (up <= 0) return;
		const standing = summit.share * up * (1 - hollow + hollow * up);
		if (standing > highest || (standing === highest && best && summit.id < best.id)) {
			best = summit;
			highest = standing;
		}
	};
	for (const summit of heights.standalone ?? []) weigh(summit);
	for (let j = tj - ring; j <= tj + ring; j++) {
		for (let i = ti - ring; i <= ti + ring; i++) {
			for (const summit of heights.tiles.get(tileKey(i, j))?.summits ?? []) weigh(summit);
		}
	}
	return best;
}

/** The peak a scatter point's id names, as the heights show it; nothing where it does not show. */
export function summitOf(heights: Heights, id: string): Summit | undefined {
	const alone = heights.standalone?.find((each) => each.id === id);
	if (alone) return alone;
	for (const tile of heights.tiles.values()) {
		const summit = tile.summits?.find((each) => each.id === id);
		if (summit) return summit;
	}
	return undefined;
}
