// The tilted view of the terrain, after mapgen4: the ground is seen from slightly in front, so
// each point is drawn lifted up the page in proportion to its height. Nearer (southern) terrain
// can hide terrain behind it, and the ink outlines are drawn exactly where the surface folds
// out of sight.
//
// Each screen tile is scanned column by column from front to back. A tile only ever shows
// terrain from its own rows down to the farthest a point can be lifted, so it reads a bounded
// window of the heightfield and is cached by the fingerprints of the height tiles under it.
import type { TerrainStyle } from '@map/packs';
import type { RasterItem, Ring } from '@map/scene';
import { Fingerprint } from '@map/shared';
import { contourRings } from '../contour';
import type { Grid } from '../grid';
import { LIGHT } from '../light';
import { clamp01 } from '../math';
import { type Heightfield, TERRAIN_TILE_CELLS } from './heightfield';

/** The view renders this many pixels per heightfield cell each way: print-fine shading. */
const PIXELS_PER_CELL = 2;
/** Pixels along each side of a view tile, which covers the same ground as a height tile. */
const T = TERRAIN_TILE_CELLS * PIXELS_PER_CELL;
/**
 * A point on the ground counts as seen when the surface drawn over it is no nearer than this
 * many pixels: interpolation keeps the two from matching exactly.
 */
const SEEN_TOLERANCE_CELLS = 1.5;
/**
 * Fold lines sit on a crest's crease, which the scan resolves only to a pixel or two, so they
 * count as seen with a looser tolerance.
 */
const OUTLINE_TOLERANCE_CELLS = 3;
/** Tile indexes fit in 20 bits on any world, so (ti, tj) packs into one exact number. */
const INDEX_OFFSET = 2 ** 19;
const INDEX_STRIDE = 2 ** 20;
const OUTLINE_SMOOTHING_PASSES = 2;
const CHAIKIN_NEAR = 0.25;
const CHAIKIN_FAR = 0.75;
const BYTE_MAX = 255;

export interface ViewTile {
	ti: number;
	tj: number;
	fingerprint: string;
	/** World y (meters) of the surface seen at each pixel center, row by row from the north. */
	seenY: Float32Array;
	/** How deep in shadow the surface seen is, 0 to 255. */
	shadow: Uint8Array;
	/** Where lifted land covers what would otherwise be water, as closed rings on the page. */
	overhang: Ring[];
	/** Where the terrain folds out of sight, as visible polylines on the page. */
	outlines: Ring[];
}

/** A tile with no land in reach: nothing to draw, and nothing hides what lies under it. */
function emptyTile(ti: number, tj: number, fingerprint: string): ViewTile {
	return {
		ti,
		tj,
		fingerprint,
		seenY: new Float32Array(),
		shadow: new Uint8Array(),
		overhang: [],
		outlines: [],
	};
}

export class ViewCache {
	tiles = new Map<string, ViewTile>();
	/** Shading items as last built per tile, reused while the tile and the land are unchanged. */
	shading = new Map<string, RasterItem>();
	computed = 0;
	reused = 0;
}

export interface ViewOptions {
	style: TerrainStyle;
	metersPerMm: number;
	/** The tallest the terrain can stand: bounds how far anything is lifted. */
	maxHeightM: number;
}

function tileKey(ti: number, tj: number): string {
	return `${ti},${tj}`;
}

/** Corner cutting on an open polyline, keeping its ends. */
function smoothOpen(points: number[], passes: number): number[] {
	let current = points;
	for (let pass = 0; pass < passes && current.length >= 6; pass++) {
		const out = [current[0] ?? 0, current[1] ?? 0];
		for (let k = 0; k + 3 < current.length; k += 2) {
			const ax = current[k] ?? 0;
			const ay = current[k + 1] ?? 0;
			const bx = current[k + 2] ?? 0;
			const by = current[k + 3] ?? 0;
			out.push(ax + (bx - ax) * CHAIKIN_NEAR, ay + (by - ay) * CHAIKIN_NEAR);
			out.push(ax + (bx - ax) * CHAIKIN_FAR, ay + (by - ay) * CHAIKIN_FAR);
		}
		out.push(current.at(-2) ?? 0, current.at(-1) ?? 0);
		current = out;
	}
	return current;
}

function polylineLength(points: readonly number[]): number {
	let length = 0;
	for (let k = 2; k + 1 < points.length; k += 2) {
		const dx = (points[k] ?? 0) - (points[k - 2] ?? 0);
		const dy = (points[k + 1] ?? 0) - (points[k - 1] ?? 0);
		length += Math.sqrt(dx * dx + dy * dy);
	}
	return length;
}

/** The terrain as seen in the tilted view, tile by tile. */
export class TerrainView {
	private readonly byIndex = new Map<number, ViewTile>();
	/** Size of a view pixel on the ground, in meters. */
	readonly pixelM: number;
	/** Fingerprint of every tile: equal keys mean the same terrain is seen everywhere. */
	readonly key: string;

	constructor(
		readonly heights: Heightfield,
		readonly tiles: ReadonlyMap<string, ViewTile>,
		/** Map meters the ground is lifted up the page per meter of height. */
		readonly liftPerM: number,
	) {
		this.pixelM = heights.cellM / PIXELS_PER_CELL;
		const key = new Fingerprint().add(liftPerM);
		for (const [id, tile] of tiles) {
			this.byIndex.set((tile.ti + INDEX_OFFSET) * INDEX_STRIDE + tile.tj + INDEX_OFFSET, tile);
			key.addString(id).addString(tile.fingerprint);
		}
		this.key = key.digest();
	}

	liftAt(x: number, y: number): number {
		return this.heights.sample(x, y) * this.liftPerM;
	}

	/** World y of the surface seen at a point on the page, or undefined where no terrain is. */
	seenYAt(x: number, pageY: number): number | undefined {
		const i = Math.floor(x / this.pixelM);
		const s = Math.floor(pageY / this.pixelM);
		const ti = Math.floor(i / T);
		const tj = Math.floor(s / T);
		const tile = this.byIndex.get((ti + INDEX_OFFSET) * INDEX_STRIDE + tj + INDEX_OFFSET);
		if (!tile) return undefined;
		return tile.seenY[(s - tile.tj * T) * T + (i - tile.ti * T)];
	}

	/** How far a point on the ground is lifted, and whether nearer terrain hides it. */
	place(x: number, y: number): { liftM: number; visible: boolean } {
		const liftM = this.liftAt(x, y);
		const seen = this.seenYAt(x, y - liftM);
		const visible = seen === undefined || seen <= y + SEEN_TOLERANCE_CELLS * this.pixelM;
		return { liftM, visible };
	}

	/** The page point a point on the ground is drawn at, whether or not it is hidden. */
	project(x: number, y: number): [number, number] {
		return [x, y - this.liftAt(x, y)];
	}
}

/**
 * Heights at the pixel centers of a tile's window, sampled once for the scan: the window's
 * heightfield cells are read once, then upsampled bilinearly.
 */
class Window {
	readonly width: number;
	readonly values: Float32Array;
	readonly empty: boolean;

	constructor(
		heights: Heightfield,
		readonly i0: number,
		readonly j0: number,
		width: number,
		height: number,
	) {
		this.width = width;
		this.values = new Float32Array(width * height);
		// Pixel p has its center at (p + 0.5) / PIXELS_PER_CELL cells, i.e. cell coordinate
		// (p + 0.5) / PIXELS_PER_CELL - 0.5 between cell centers.
		const cellOf = (pixel: number) => (pixel + 0.5) / PIXELS_PER_CELL - 0.5;
		const ci0 = Math.floor(cellOf(i0));
		const cj0 = Math.floor(cellOf(j0));
		const cw = Math.ceil(cellOf(i0 + width)) - ci0 + 2;
		const ch = Math.ceil(cellOf(j0 + height)) - cj0 + 2;
		const cells = new Float32Array(cw * ch);
		let any = false;
		for (let j = 0; j < ch; j++) {
			for (let i = 0; i < cw; i++) {
				const value = heights.at(ci0 + i, cj0 + j);
				cells[j * cw + i] = value;
				if (value > 0) any = true;
			}
		}
		this.empty = !any;
		if (!any) return;
		for (let j = 0; j < height; j++) {
			const gy = cellOf(j0 + j) - cj0;
			const cj = Math.floor(gy);
			const fy = gy - cj;
			for (let i = 0; i < width; i++) {
				const gx = cellOf(i0 + i) - ci0;
				const ci = Math.floor(gx);
				const fx = gx - ci;
				const k = cj * cw + ci;
				const top = (cells[k] ?? 0) * (1 - fx) + (cells[k + 1] ?? 0) * fx;
				const bottom = (cells[k + cw] ?? 0) * (1 - fx) + (cells[k + cw + 1] ?? 0) * fx;
				this.values[j * width + i] = top * (1 - fy) + bottom * fy;
			}
		}
	}

	at(i: number, j: number): number {
		return this.values[(j - this.j0) * this.width + (i - this.i0)] ?? 0;
	}
}

function computeTile(
	ti: number,
	tj: number,
	heights: Heightfield,
	maxLiftCells: number,
	liftPerM: number,
	fingerprint: string,
	options: ViewOptions,
): ViewTile | undefined {
	const { style, metersPerMm } = options;
	const cell = heights.cellM / PIXELS_PER_CELL;
	const i0 = ti * T;
	const j0 = tj * T;
	const southmost = j0 + T + maxLiftCells;
	const window = new Window(heights, i0 - 1, j0 - 1, T + 2, southmost - j0 + 4);
	if (window.empty) return undefined;
	const liftCells = (height: number) => (height * liftPerM) / cell;
	const exaggeration = style.shadingExaggeration;
	const shading = new Float32Array(window.values.length);
	for (let j = j0; j <= southmost + 1; j++) {
		for (let i = i0; i < i0 + T; i++) {
			if (window.at(i, j) <= 0) continue;
			const gx = ((window.at(i + 1, j) - window.at(i - 1, j)) / (2 * cell)) * exaggeration;
			const gy = ((window.at(i, j + 1) - window.at(i, j - 1)) / (2 * cell)) * exaggeration;
			const lit = (-gx * LIGHT.x - gy * LIGHT.y + LIGHT.z) / Math.sqrt(gx * gx + gy * gy + 1);
			shading[(j - window.j0) * window.width + (i - window.i0)] = clamp01(
				(LIGHT.z - lit) / LIGHT.z,
			);
		}
	}
	const shadowAt = (i: number, j: number) =>
		shading[(j - window.j0) * window.width + (i - window.i0)] ?? 0;

	const seenY = new Float32Array(T * T);
	const shadow = new Uint8Array(T * T);
	const landSeen = new Uint8Array(T * T);
	for (let column = 0; column < T; column++) {
		const i = i0 + column;
		let horizon = j0 + T;
		let southSy = southmost + 1 - liftCells(window.at(i, southmost + 1));
		for (let j = southmost; j >= j0; j--) {
			const sy = j - liftCells(window.at(i, j));
			const from = Math.max(j0, Math.ceil(sy));
			for (let s = from; s < horizon; s++) {
				const t = southSy > sy ? clamp01((s - sy) / (southSy - sy)) : 0;
				const k = (s - j0) * T + column;
				seenY[k] = (j + t + 0.5) * cell;
				shadow[k] = Math.round(BYTE_MAX * (shadowAt(i, j) * (1 - t) + shadowAt(i, j + 1) * t));
				landSeen[k] = window.at(i, t < 0.5 ? j : j + 1) > 0 ? 1 : 0;
			}
			if (from < horizon) horizon = from;
			southSy = sy;
		}
	}

	const tolerance = OUTLINE_TOLERANCE_CELLS * cell;
	const inTile = (x: number, pageY: number) => {
		const column = Math.floor(x / cell) - i0;
		const row = Math.floor(pageY / cell) - j0;
		return column >= 0 && column < T && row >= 0 && row < T ? row * T + column : -1;
	};

	// The surface folds out of sight where it climbs away from the viewer faster than the tilt
	// lifts it: there, going north, the page position stops rising.
	const foldGrid: Grid = {
		cell,
		originI: i0 - 1,
		originJ: j0,
		width: T + 2,
		height: southmost - j0 + 1,
	};
	const fold = new Float64Array(foldGrid.width * foldGrid.height);
	for (let gj = 0; gj < foldGrid.height; gj++) {
		for (let gi = 0; gi < foldGrid.width; gi++) {
			// The border never folds, so every contour closes inside the window.
			const border =
				gi === 0 || gj === 0 || gi === foldGrid.width - 1 || gj === foldGrid.height - 1;
			const i = foldGrid.originI + gi;
			const j = foldGrid.originJ + gj;
			const rise = (window.at(i, j + 1) - window.at(i, j - 1)) / (2 * cell);
			fold[gj * foldGrid.width + gi] = border ? 1 : 1 - liftPerM * rise;
		}
	}
	const minOutlineM = style.minOutlineMm * metersPerMm;
	const outlines: Ring[] = [];
	for (const ring of contourRings(foldGrid, fold)) {
		const n = ring.length / 2;
		const page: number[] = [];
		const keep: boolean[] = [];
		const inside: boolean[] = [];
		for (let v = 0; v <= n; v++) {
			const x = ring[(v % n) * 2] ?? 0;
			const y = ring[(v % n) * 2 + 1] ?? 0;
			const pageY = y - heights.sample(x, y) * liftPerM;
			const k = inTile(x, pageY);
			page.push(x, pageY);
			inside.push(k >= 0);
			keep.push(k >= 0 && (seenY[k] ?? Number.POSITIVE_INFINITY) <= y + tolerance);
		}
		let run: number[] = [];
		const flush = () => {
			if (run.length >= 4) {
				const smooth = smoothOpen(run, OUTLINE_SMOOTHING_PASSES);
				if (polylineLength(smooth) >= minOutlineM) outlines.push(Float64Array.from(smooth));
			}
			run = [];
		};
		for (let v = 0; v <= n; v++) {
			const x = page[v * 2] ?? 0;
			const y = page[v * 2 + 1] ?? 0;
			if (keep[v]) {
				// A run entering from a neighboring tile starts at the edge it crossed, so the
				// two tiles' outlines meet.
				if (run.length === 0 && v > 0 && !inside[v - 1]) {
					run.push(page[(v - 1) * 2] ?? 0, page[(v - 1) * 2 + 1] ?? 0);
				}
				run.push(x, y);
			} else {
				if (run.length > 0 && !inside[v]) run.push(x, y);
				flush();
			}
		}
		flush();
	}

	// Lifted land seen where the ground itself is water: the land overhangs the sea.
	const overhangGrid: Grid = {
		cell,
		originI: i0 - 1,
		originJ: j0 - 1,
		width: T + 2,
		height: T + 2,
	};
	const overhangField = new Float64Array(overhangGrid.width * overhangGrid.height).fill(-1);
	let anyOverhang = false;
	for (let row = 0; row < T; row++) {
		for (let column = 0; column < T; column++) {
			const covers = landSeen[row * T + column] === 1 && window.at(i0 + column, j0 + row) <= 0;
			if (!covers) continue;
			overhangField[(row + 1) * overhangGrid.width + column + 1] = 1;
			anyOverhang = true;
		}
	}
	return {
		ti,
		tj,
		fingerprint,
		seenY,
		shadow,
		overhang: anyOverhang ? contourRings(overhangGrid, overhangField) : [],
		outlines,
	};
}

/** The tilted view over every tile where terrain can be seen. */
export function terrainView(
	heights: Heightfield,
	heightTiles: Iterable<[number, number]>,
	options: ViewOptions,
	cache: ViewCache,
): TerrainView {
	const pixelM = heights.cellM / PIXELS_PER_CELL;
	const tileM = pixelM * T;
	const liftPerM = (options.style.liftMmPerKm / 1000) * options.metersPerMm;
	const maxLiftCells = Math.ceil((options.maxHeightM * liftPerM) / pixelM) + 1;
	const reachTiles = Math.ceil((maxLiftCells + 2) / T);
	const wanted = new Map<string, [number, number]>();
	for (const [hi, hj] of heightTiles) {
		for (let k = 0; k <= reachTiles; k++) wanted.set(tileKey(hi, hj - k), [hi, hj - k]);
	}
	const key = JSON.stringify({
		style: options.style,
		metersPerMm: options.metersPerMm,
		maxLiftCells,
	});
	const tiles = new Map<string, ViewTile>();
	for (const [id, [ti, tj]] of wanted) {
		const fingerprint = new Fingerprint().addString(key).add(ti).add(tj);
		// Height tiles under the window: one row north, down to the farthest lifted row south.
		const northM = tj * tileM - heights.cellM;
		const southM = (tj * T + T + maxLiftCells + 4) * pixelM + heights.cellM;
		for (let hj = Math.floor(northM / tileM); hj <= Math.floor(southM / tileM); hj++) {
			for (let hi = ti - 1; hi <= ti + 1; hi++)
				fingerprint.addString(heights.fingerprintOf(hi, hj));
		}
		const digest = fingerprint.digest();
		let tile = cache.tiles.get(id);
		if (tile && tile.fingerprint === digest) {
			cache.reused += 1;
		} else {
			tile =
				computeTile(ti, tj, heights, maxLiftCells, liftPerM, digest, options) ??
				emptyTile(ti, tj, digest);
			cache.tiles.set(id, tile);
			cache.computed += 1;
		}
		if (tile.seenY.length > 0) tiles.set(id, tile);
	}
	for (const id of cache.tiles.keys()) if (!tiles.has(id)) cache.tiles.delete(id);
	return new TerrainView(heights, tiles, liftPerM);
}
