// The base heightfield h0 (DATA_MODEL §6, step 2), after mapgen4: heights in meters on a
// world-anchored grid, with how far each cell lies from the shore. Land rises gently inland
// from the natural coast; water is kept as far out as the coast is drawn. Painted relief is
// elevation intent, rising smoothly inward from the edge of what was painted; low intent
// gives rolling ground, and peaks blend in by the square of the intent, so plains become
// foothills and foothills become mountains without a step anywhere. Peaks grow from a range's
// edge to its middle, as large as the range is wide, and stand at scattered, world-anchored
// points: repainting changes how high they reach, never where they are.
//
// Computed in tiles: a tile reads only the coast and relief within a padding that covers the
// farthest any of them reaches, so it is fingerprinted and recomputed only when those change.
import type { ReliefClass, TerrainGenerator } from '@map/packs';
import { type Bounds, type SeaField, SURFACE_TILE_CELLS, type TileRivers } from '@map/scene';
import { cosSin, Fingerprint, hashString, noise3 } from '@map/shared';
import { getBoundsPaths, type Paths64 } from 'clipper2-ts';
import { addPaths, pathsToRings, type WorldFrame } from '../geometry';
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
	PEAK_SCALE,
	type PeakPatch,
	type PeakPatches,
	peakOffsetOf,
	peakPatchesKey,
	peakPatchKey,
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
	/** What the tile was computed from: anything built on it depends on this. */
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
}

/** Heights in meters on a world-anchored grid, kept for every tile with land or water near it. */
export interface Heights {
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

/**
 * A reader of the ground that remembers the tile it read last: following a course point by
 * point, nearly every read lands on the same tile as the one before.
 */
export function groundReader(heights: Heights): GroundReader {
	let lastTi = Number.NaN;
	let lastTj = Number.NaN;
	let last: HeightTile | undefined;
	const cell = (field: 'heights' | 'inland', ci: number, cj: number, empty: number) => {
		const ti = Math.floor(ci / T);
		const tj = Math.floor(cj / T);
		if (ti !== lastTi || tj !== lastTj) {
			lastTi = ti;
			lastTj = tj;
			last = heights.tiles.get(tileKey(ti, tj));
		}
		return last ? (last[field][(cj - tj * T) * T + ci - ti * T] ?? empty) : empty;
	};
	const valueAt = (field: 'heights' | 'inland', x: number, y: number, empty: number) => {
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

	mask(grid: Grid, outline: Paths64, quantumM: number): OutlineMask {
		const print = new Fingerprint();
		addPaths(print, outline);
		const digest = print.digest();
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

	/** Everything painted with any of the given outlines, as one mask, and the room it has. */
	zone(
		grid: Grid,
		outlines: readonly OutlineMask[],
		make: (mask: Uint8Array, rows: Rows) => PaintedZone,
	): PaintedZone {
		const key = outlines.map(({ digest }) => digest).join('+');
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
			held = make(mask, rows);
		}
		this.usedZones.set(key, held);
		return held;
	}
}

/** Tile results from previous runs, reused when a tile's fingerprint matches. */
export class HeightCache {
	tiles = new Map<string, HeightTile>();
	/** Tiles found to be open water, by the fingerprint they were found with. */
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

/** A class that lets the ground down inside what was painted with it, and where that is. */
interface Basin {
	dropM: number;
	painted: PaintedZone;
}

/**
 * Masks of the land, each intent level and each basin over the whole region, at the
 * heightfield's cells.
 */
interface RegionMasks {
	grid: Grid;
	land: RegionMask;
	levels: IntentLevel[];
	basins: Basin[];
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

	/** Each peak: its id, its summit, how far its foot lies from it, and how high it stands, as a share of the tallest. */
	each(visit: (id: string, x: number, y: number, footM: number, share: number) => void): void {
		for (let k = 0; k < this.ids.length; k++) {
			const top = this.top[k] ?? 0;
			visit(
				this.ids[k] ?? '',
				this.x[k] ?? 0,
				this.y[k] ?? 0,
				(this.reach[k] ?? 0) * top,
				(this.height[k] ?? 0) * top,
			);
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

/** The seed the terrain's peaks are scattered by. */
function peakSeedOf(frame: WorldFrame): number {
	return hashString('terrain/peaks', frame.seed);
}

/** A peak patch, with the tiles whose heights it can change. */
interface PatchReach {
	id: string;
	patch: PeakPatch;
	/** What a tile's fingerprint takes of it. */
	key: string;
	touches(tile: Bounds): boolean;
}

/**
 * The tiles each peak patch can change: those that scatter its peak where it first stood, and
 * those its slopes reach where it now stands, its foot grown with it.
 */
function patchReaches(
	patches: PeakPatches,
	generator: TerrainGenerator,
	frame: WorldFrame,
	metersPerMm: number,
): PatchReach[] {
	const marginM = peakFootMm(generator) * metersPerMm;
	const seed = peakSeedOf(frame);
	const reaches: PatchReach[] = [];
	for (const id of Object.keys(patches).sort()) {
		const patch = patches[id];
		const first = patch && sitePosition(id, seed);
		if (!patch || !first) continue;
		const offset = peakOffsetOf(patch);
		const now = offset ? { x: first.x + offset.x, y: first.y + offset.y } : first;
		const footM = marginM * Math.max(1, peakScaleOf(patch));
		reaches.push({
			id,
			patch,
			key: peakPatchKey(id, patch),
			touches: (tile) =>
				nearBounds(tile, first.x, first.y, marginM) ||
				(!patch.removed && nearBounds(tile, now.x, now.y, footM)),
		});
	}
	return reaches;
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

/**
 * One level's peaks around a tile, as a function of position: how high they stand, as a share
 * of the tallest. Each peak is as large as its own place calls for, so sizes vary from one to
 * the next without a step. It falls away from its point along flat faces that meet in ridges,
 * like a cut stone rather than a cone, and the ground takes the tallest peak over it.
 *
 * The scatter is hierarchical: where peaks are wanted larger, the smaller ones between them
 * drop out and the rest stay where they are.
 */
class PeakField {
	private readonly bands: PeakBand[];
	/** Peaks made in a shape of their own, each with its foot and its height as a share. */
	private readonly shaped: { peak: Peak; shape: PeakShape; footM: number; share: number }[] = [];
	private readonly hollow: number;
	private readonly generator: TerrainGenerator;

	constructor(
		tile: Grid,
		generator: TerrainGenerator,
		metersPerMm: number,
		sizes: readonly PeakSize[],
		places: PeakPlaces,
		seed: number,
		patches: PeakPatches,
	) {
		this.hollow = generator.peakHollow;
		this.generator = generator;
		const largestM = generator.peakSpacingMm * metersPerMm;
		const smallestM = largestM * (sizes.at(-1)?.sizeShare ?? 1);
		const margin = peakFootMm(generator) * metersPerMm;
		const foldM = largestM * generator.foldOfSpacing;
		const own = gridBounds(tile);
		const bounds = {
			minX: own.minX - margin,
			minY: own.minY - margin,
			maxX: own.maxX + margin,
			maxY: own.maxY + margin,
		};
		const massifM = largestM * generator.massifOfSpacing;
		const banded: Peak[][] = sizes.map(() => []);
		const spacingAt = (x: number, y: number) => places.spacingAt(x, y);
		const spec = { finestSpacingM: smallestM, spacingAt, seed };
		const add = (site: ScatterPoint, patch: PeakPatch | undefined): void => {
			const standing = places.standingAt(site.x, site.y);
			if (standing <= 0) return;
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
			const scale = peakScaleOf(patch);
			const offset = peakOffsetOf(patch);
			const peak: Peak = {
				id: site.id,
				x: site.x + (offset?.x ?? 0),
				y: site.y + (offset?.y ?? 0),
				reachM: spacingM * generator.peakReachOfSpacing * scale,
				// No peak stands taller than the tallest: one set larger than that grows wider alone.
				height: Math.min(1, (from + (to - from) * toNext) * standing * scale),
				cut: standing,
				top:
					(1 - generator.peakVariation * (lower ?? 0)) * (1 - generator.massifVariation * massif),
				faces: normals,
			};
			// A peak moved or grown reaches the tile only as far as its own foot does.
			const footM = peak.reachM * CORNER_REACH + foldM;
			if (patch && !nearBounds(own, peak.x, peak.y, footM)) return;
			const shape = peakShapeOf(patch);
			if (shape) {
				const share = peak.height * peak.top;
				this.shaped.push({ peak, shape, footM: peak.reachM * peak.top, share });
				return;
			}
			banded[larger]?.push(peak);
		};
		for (const site of scatter(bounds, spec)) if (!patches[site.id]) add(site, undefined);
		// A peak changed by hand is made wherever it first stood, and set where it now stands. In
		// the order of their ids, so every tile meets them alike.
		for (const id of Object.keys(patches).sort()) {
			const patch = patches[id];
			if (!patch || patch.removed) continue;
			const site = siteOf(id, spec);
			if (site) add(site, patch);
		}
		this.bands = banded.filter((peaks) => peaks.length > 0).map((peaks) => new PeakBand(peaks));
	}

	/**
	 * The peaks whose summits stand inside bounds, each above every other peak there: those that
	 * show on the map, and that a pointer can mean. A peak several levels make is kept as large
	 * as the largest of them makes it.
	 */
	summitsIn(bounds: Bounds, out: Map<string, Summit>): void {
		const show = (id: string, x: number, y: number, footM: number, share: number) => {
			if (!nearBounds(bounds, x, y, 0) || this.at(x, y, 0, 0) > share) return;
			const held = out.get(id);
			if (!held || held.share < share) out.set(id, { id, x, y, footM, share });
		};
		for (const band of this.bands) band.each(show);
		for (const { peak, footM, share } of this.shaped) show(peak.id, peak.x, peak.y, footM, share);
	}

	/**
	 * Height at a point (already bent by the folds), as a share of the tallest peaks. `facet`
	 * is how cut the faces are here and `round` how far peaks are domes, each 0 to 1: low
	 * ground keeps round tops.
	 */
	at(x: number, y: number, facet: number, round: number): number {
		let highest = 0;
		for (const band of this.bands) highest = band.at(x, y, facet, this.hollow, round, highest);
		for (const { peak, shape, footM, share } of this.shaped) {
			const dx = x - peak.x;
			const dy = y - peak.y;
			const standing = shape.at(Math.sqrt(dx * dx + dy * dy), { footM, share }, this.generator);
			if (standing > highest) highest = standing;
		}
		return highest;
	}
}

/** Whether two masks of one size hold the very same cells. */
function sameCells(one: Uint8Array, other: Uint8Array): boolean {
	const a = maskWords(one);
	const b = maskWords(other);
	for (let w = 0; w < a.length; w++) if (a[w] !== b[w]) return false;
	return true;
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
	fingerprint: string,
	window: Grid,
	masks: RegionMasks,
	input: HeightInput,
	coastline: () => SegmentIndex,
	patches: PeakPatches,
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
	// Levels that cover the very same ground around the tile share everything worked out from
	// it: a lower class with nothing of its own painted here, as a range with no hills beside it.
	const covered: { cells: Uint8Array; depth: Float64Array | undefined }[] = [];
	const depths = masks.levels.map((level) => {
		if (!level.painted) return undefined;
		const cells = cropGrid(masks.grid, level.painted.mask, window);
		let held = covered.find((other) => sameCells(other.cells, cells));
		if (!held) {
			held = { cells, depth: cells.includes(1) ? depthInside(window, cells) : undefined };
			covered.push(held);
		}
		return held.depth;
	});
	const lowlandWavelengthM = generator.lowlandWavelengthMm * metersPerMm;
	const hillWavelengthM = generator.hillWavelengthMm * metersPerMm;
	const lowlandSeed = hashString('terrain/lowland', frame.seed);
	const hillSeed = hashString('terrain/hills', frame.seed);
	const peakSeed = peakSeedOf(frame);
	const relief = depths.some((depth) => depth !== undefined);
	// Low ground has no edge where it meets water: the water beside it counts as part of it,
	// as far out as an edge can matter, so it runs level into the sea or a lake.
	const besideM = edgeDepthCells(generator) * window.cell;
	const sunk = masks.basins.map(({ painted }) => {
		const basin = cropGrid(masks.grid, painted.mask, window);
		if (!basin.includes(1)) return undefined;
		const fromBasin = depthInside(
			window,
			basin.map((cell) => 1 - cell),
		);
		const landOf = cropGrid(masks.grid, masks.land.mask, window);
		return depthInside(
			window,
			basin.map((cell, k) =>
				cell === 1 || (landOf[k] === 0 && (fromBasin[k] ?? 0) <= besideM) ? 1 : 0,
			),
		);
	});
	const sizes = peakSizes(generator);
	const edgeRampM = generator.edgeRampMm * metersPerMm;
	/** How far each level has let the ground in at the cell in hand, 0 to 1. */
	const entered = new Float64Array(masks.levels.length);
	// Room: how deep relief runs near a point, as far as it matters for telling thin from wide.
	// The lowest level covers everything painted, so its depth is the room for all of them.
	const roomOf = (depth: Float64Array | undefined) =>
		depth ? roomAround(window, depth, ROOM_CELLS) : undefined;
	const room = roomOf(depths.find((depth) => depth !== undefined));
	const sunkRooms = sunk.map(roomOf);
	const edgeSeed = hashString('terrain/edge', frame.seed);
	// A level's peaks are built when the tile first needs them, once for all levels with the
	// same room as far as the tile reads it. A peak changed by hand is made where it first stood,
	// which may lie beyond what the tile reads: then each level builds its own.
	const fields = new Map<RoomField, PeakField>();
	const sized = roomCellsAround(masks.grid, generator, ti, tj);
	const shared = Object.keys(patches).length === 0;
	const peaksOf = (room: RoomField): PeakField => {
		let field = fields.get(room);
		if (!field) {
			for (const [other, built] of fields) {
				if (shared && sameRoom(room, other, sized)) field = built;
			}
			field ??= new PeakField(
				{ cell: window.cell, originI: ti * T, originJ: tj * T, width: T, height: T },
				generator,
				metersPerMm,
				sizes,
				peakPlaces(room, generator, metersPerMm, edgeSeed),
				peakSeed,
				patches,
			);
			fields.set(room, field);
		}
		return field;
	};
	const foldM = generator.peakSpacingMm * metersPerMm * generator.foldOfSpacing;
	const foldWavelengthM = generator.peakSpacingMm * metersPerMm * generator.foldWavelengthOfSpacing;
	/** The height relief adds at a cell of the window: rolling ground, and each level's peaks. */
	const reliefAt = (k: number, x: number, y: number): number => {
		// The ground rises from each level's edge over a ramp no longer than the room allows.
		// Away from any relief there is no room, and nothing to work out.
		const rampM = Math.min(edgeRampM, (room?.[k] ?? 0) * RAMP_OF_ROOM);
		if (rampM <= 0) return 0;
		const fromM = generator.peakStartOfRamp * rampM;
		let intent = 0;
		masks.levels.forEach((level, index) => {
			const depth = depths[index]?.[k] ?? 0;
			const within =
				level.painted && depth > fromM ? smoothstep((depth - fromM) / (rampM - fromM)) : 0;
			entered[index] = within;
			intent += level.share * within;
		});
		// `intent` is how far inside relief the point is at all, by its class's level.
		if (intent <= 0) return 0;
		// The slopes of every peak are bent by one slow noise, so no face is quite flat.
		const u = x / foldWavelengthM;
		const v = y / foldWavelengthM;
		const bentX = x + foldM * noise3(u, v, FOLD_Z, peakSeed);
		const bentY = y + foldM * noise3(u, v, FOLD_Z + FOLD_AXIS_OFFSET, peakSeed);
		// Low ground keeps round tops: hills are domes, and a range's peaks sharpen as it rises.
		const round =
			generator.peakRound *
			(1 -
				smoothstep(
					(intent - generator.peakRoundBelow) /
						(generator.peakSharpFrom - generator.peakRoundBelow),
				));
		// Each level raises its own peaks, by the square of the intent it reaches.
		let peaks = 0;
		let before = 0;
		let lastField: PeakField | undefined;
		let lastHeight = 0;
		masks.levels.forEach((level, index) => {
			const reached = before + level.share;
			const within = entered[index] ?? 0;
			if (level.painted && within > 0) {
				const field = peaksOf(level.painted.room);
				if (field !== lastField) {
					lastField = field;
					lastHeight = field.at(bentX, bentY, generator.peakFacet * intent * (1 - round), round);
				}
				peaks += (reached * reached - before * before) * within * lastHeight;
			}
			before = reached;
		});
		const roll = HALF + HALF * noise3(x / hillWavelengthM, y / hillWavelengthM, HILL_Z, hillSeed);
		return (1 - intent * intent) * intent * generator.hillM * roll + generator.peakM * peaks;
	};
	/**
	 * How far into a basin a cell of the window lies, 0 to 1, and how far the ground is let
	 * down there. A basin's edge eases in as a range's does.
	 */
	const basinAt = (k: number): { low: number; dropM: number } => {
		let low = 0;
		let dropM = 0;
		masks.basins.forEach((basin, index) => {
			const depth = sunk[index]?.[k] ?? 0;
			const rampM = Math.min(edgeRampM, (sunkRooms[index]?.[k] ?? 0) * RAMP_OF_ROOM);
			if (depth <= 0 || rampM <= 0) return;
			const fromM = generator.peakStartOfRamp * rampM;
			if (depth <= fromM) return;
			const within = smoothstep((depth - fromM) / (rampM - fromM));
			low = Math.max(low, within);
			dropM += basin.dropM * within;
		});
		return { low, dropM };
	};
	const basins = sunk.some((depth) => depth !== undefined);
	const heights = new Float32Array(T * T);
	const inland = new Float32Array(T * T);
	const lows = basins ? new Float32Array(T * T) : undefined;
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
				if (lows) lows[cell] = basinAt(k).low;
				continue;
			}
			const swell = noise3(x / lowlandWavelengthM, y / lowlandWavelengthM, LOWLAND_Z, lowlandSeed);
			const bank = generator.bankM * smoothstep(toCoast / shoreBankM);
			const rise =
				smoothstep(toCoast / riseM) * (generator.landRiseM + generator.lowlandNoiseM * swell);
			let height = bank + rise;
			if (relief) height += reliefAt(k, x, y);
			if (lows) {
				const { low, dropM } = basinAt(k);
				if (low > 0) {
					// Low ground lies lower all over, and near the water has no bank: the shore's
					// step is taken out of it, less and less as the land rises inland. It keeps a
					// little of that rise, so it never sinks to the water's level.
					const atShore = 1 - smoothstep(toCoast / riseM);
					height = Math.max(height - dropM - low * atShore * bank, generator.basinFloor * rise);
					lows[cell] = low;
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
	for (const field of new Set(fields.values())) field.summitsIn(own, standing);
	const summits = [...standing.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
	return {
		ti,
		tj,
		fingerprint,
		heights,
		inland,
		...(low ? { low } : {}),
		...(summits.length > 0 ? { summits } : {}),
	};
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
 * The intent as steps, lowest class first. Each step covers everything painted at least that
 * high, so a higher class rises out of the lower ones around it, and the steps add up to the
 * class's level deep inside it. Every class of the pack takes part, painted or not, so the
 * first stroke of one class never changes the shape of another.
 */
function intentLevels(
	{ relief, generator, frame, metersPerMm }: HeightInput,
	grid: Grid,
	memo: PaintedMemo,
): IntentLevel[] {
	const ordered = relief
		.filter(({ cls }) => cls.level > 0)
		.sort(
			(a, b) =>
				a.cls.level - b.cls.level || (a.cls.id < b.cls.id ? -1 : a.cls.id > b.cls.id ? 1 : 0),
		);
	const own = ordered.map(({ outline }) =>
		outline.length > 0 ? memo.mask(grid, outline, frame.quantumM) : undefined,
	);
	const zoneOf = (mask: Uint8Array, rows: Rows) =>
		paintedZone(grid, mask, rows, 0, generator, metersPerMm);
	return ordered.map(({ cls }, index) => {
		// A level with nothing of its own painted covers the very ground of the level above: the
		// two share one mask, and one room.
		const painted = own.slice(index).filter((mask) => mask !== undefined);
		return {
			share: cls.level - (ordered[index - 1]?.cls.level ?? 0),
			...(painted.length > 0 ? { painted: memo.zone(grid, painted, zoneOf) } : {}),
		};
	});
}

/** The classes that let the ground down, each where it was painted. */
function basinsOf(
	{ relief, generator, frame, metersPerMm }: HeightInput,
	grid: Grid,
	memo: PaintedMemo,
): Basin[] {
	const zoneOf = (mask: Uint8Array, rows: Rows) =>
		paintedZone(grid, mask, rows, edgeDepthCells(generator), generator, metersPerMm);
	return relief.flatMap(({ cls, outline }): Basin[] => {
		if (!cls.basinM || outline.length === 0) return [];
		const painted = memo.zone(grid, [memo.mask(grid, outline, frame.quantumM)], zoneOf);
		return [{ dropM: cls.basinM, painted }];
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
 * How deep inside a painted edge the ground can still be rising, in cells: as far as its
 * ramp runs. (How large peaks grow is read from the region's coarse fields, not from a tile's
 * own window.)
 */
function edgeDepthCells(generator: TerrainGenerator): number {
	return Math.ceil(generator.edgeRampMm / generator.cellMm);
}

export function heightfield(input: HeightInput, cache: HeightCache): Heights {
	const { land, relief, generator, frame, metersPerMm } = input;
	const cellM = generator.cellMm * metersPerMm;
	const offshoreCells = generator.offshoreMm / generator.cellMm;
	const tiles = new Map<string, HeightTile>();
	if (land.length === 0) {
		cache.tiles.clear();
		cache.open.clear();
		cache.painted.clear();
		cache.last = undefined;
		cache.coast = undefined;
		cache.sea.last = undefined;
		return { cellM, offshoreCells, tiles };
	}
	const padCells =
		Math.max(coastReachCells(generator), edgeDepthCells(generator), roomPadCells(ROOM_CELLS)) +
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
	const inputs = new Fingerprint().addString(key);
	addPaths(inputs, land);
	for (const { outline } of relief) addPaths(inputs, outline);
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
	const masks: RegionMasks = {
		grid,
		land: cache.painted.land(grid, land, frame.quantumM, (mask, rows) =>
			regionMask(grid, mask, rows, generator),
		),
		levels: intentLevels(input, grid, cache.painted),
		basins: basinsOf(input, grid, cache.painted),
	};
	cache.painted.end();
	// Everything painted that shapes the ground: each level, then each basin.
	const zones = [...masks.levels, ...masks.basins].map((zone) => zone.painted);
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
	const reaches = patchReaches(patches, generator, frame, metersPerMm);
	const open = new Map<string, string>();
	for (let tj = first.tj - reachTiles; tj <= last.tj + reachTiles; tj++) {
		for (let ti = first.ti - reachTiles; ti <= last.ti + reachTiles; ti++) {
			// A tile is what it reads: the land and whatever is painted, as far as its window
			// goes, and the room of what is painted near it as far as its peaks are sized by it.
			// A zone with nothing painted in the window adds nothing, so the first stroke of a
			// class leaves every tile it doesn't reach as it was.
			const read = blocksAround(grid, blockCells, ti, tj, maskRing);
			if (!heldIn(masks.land.blocks, blocksWide, read)) continue;
			const id = tileKey(ti, tj);
			const fingerprint = new Fingerprint().addString(keyDigest).add(ti).add(tj);
			addBlocks(fingerprint, masks.land.blocks, blocksWide, read);
			// The mask says which cells are land, not where between two of them the shore runs:
			// near the shore a tile is also the stretch of coastline it measures itself from.
			coastline().addWithin(
				fingerprint,
				ti * tileM - shoreReadM,
				tj * tileM - shoreReadM,
				(ti + 1) * tileM + shoreReadM,
				(tj + 1) * tileM + shoreReadM,
			);
			zones.forEach((zone, index) => {
				if (!zone || !heldIn(zone.blocks, blocksWide, read)) return;
				fingerprint.add(index + 1);
				addBlocks(fingerprint, zone.blocks, blocksWide, read);
				const sized = blocksAround(grid, blockCells, ti, tj, roomRing);
				addBlocks(fingerprint, zone.roomBlocks, blocksWide, sized);
			});
			const tileBounds = {
				minX: ti * tileM,
				minY: tj * tileM,
				maxX: (ti + 1) * tileM,
				maxY: (tj + 1) * tileM,
			};
			const touching: Record<string, PeakPatch> = {};
			for (const reach of reaches) {
				if (!reach.touches(tileBounds)) continue;
				touching[reach.id] = reach.patch;
				fingerprint.addString(reach.key);
			}
			const digest = fingerprint.digest();
			if (cache.open.get(id) === digest) {
				open.set(id, digest);
				continue;
			}
			let tile = cache.tiles.get(id);
			if (tile?.fingerprint !== digest) {
				const window: Grid = {
					cell: cellM,
					originI: ti * T - padCells,
					originJ: tj * T - padCells,
					width: T + padCells * 2,
					height: T + padCells * 2,
				};
				tile = computeTile(ti, tj, digest, window, masks, input, coastline, touching);
				cache.computed += 1;
			}
			if (tile) {
				cache.tiles.set(id, tile);
				tiles.set(id, tile);
			} else {
				open.set(id, digest);
			}
		}
	}
	for (const id of cache.tiles.keys()) if (!tiles.has(id)) cache.tiles.delete(id);
	cache.open = open;
	const sea = seaField(
		{ land, shores: masks.land.coarse, generator, frame, metersPerMm },
		cache.sea,
	);
	const heights = { cellM, offshoreCells, tiles, sea };
	cache.last = { inputs: inputsKey, heights };
	return heights;
}

/** How far from a point a peak's summit may stand and its slopes still reach it, grown as large as a peak may be. */
export function peakReachM(generator: TerrainGenerator, metersPerMm: number): number {
	return peakFootMm(generator) * metersPerMm * PEAK_SCALE.most;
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
	const ring = Math.ceil(peakReachM(generator, metersPerMm) / tileM);
	const hollow = generator.peakHollow;
	const ti = Math.floor(x / tileM);
	const tj = Math.floor(y / tileM);
	let best: Summit | undefined;
	let highest = 0;
	for (let j = tj - ring; j <= tj + ring; j++) {
		for (let i = ti - ring; i <= ti + ring; i++) {
			for (const summit of heights.tiles.get(tileKey(i, j))?.summits ?? []) {
				const dx = x - summit.x;
				const dy = y - summit.y;
				const up = 1 - Math.sqrt(dx * dx + dy * dy) / summit.footM;
				if (up <= 0) continue;
				const standing = summit.share * up * (1 - hollow + hollow * up);
				if (standing > highest || (standing === highest && best && summit.id < best.id)) {
					best = summit;
					highest = standing;
				}
			}
		}
	}
	return best;
}

/** The peak a scatter point's id names, as the heights show it; nothing where it does not show. */
export function summitOf(heights: Heights, id: string): Summit | undefined {
	for (const tile of heights.tiles.values()) {
		const summit = tile.summits?.find((each) => each.id === id);
		if (summit) return summit;
	}
	return undefined;
}
