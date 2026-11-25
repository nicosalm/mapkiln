// Ground cover as the surface carries it: per tile, how densely trees stand. Cover fades in
// from the edge of what was painted, thins out as the land climbs and steepens, and keeps
// clear of watercourses, so forest gives way to bare peaks and to river banks without a line.
// Computed in tiles and reused while a tile's cover and the ground under it are unchanged.
import { SURFACE_TILE_CELLS } from '@map/scene';
import { Fingerprint, hashString } from '@map/shared';
import { getBoundsPaths, type Paths64 } from 'clipper2-ts';
import { addPaths, pathsToRings, type WorldFrame } from '../geometry';
import {
	cropGrid,
	depthInside,
	type Grid,
	maskWords,
	rasterize,
	wholeWords,
	windowDigest,
} from '../grid';
import { smoothstep } from '../math';
import { roomAround, roomPadCells, wanderShare } from './edge';
import { groundReader, type Heights, tileKey } from './heightfield';

const T = SURFACE_TILE_CELLS;
const PAD_EXTRA_CELLS = 1;
const HALF = 0.5;
/**
 * Cover thins out over this top share of its height limit, so a forest gives way to bare
 * peaks gradually and never stops at a line.
 */
export const HEIGHT_FADE = 0.45;

/** One painted cover class as the surface shows it. */
export interface CoverClass {
	/** How densely its trees stand where it covers fully, 0 to 1. */
	amount: number;
	/** The cover stops as the land climbs to this height. */
	maxHeightM: number;
	/** The class's natural outline on land, in world units. */
	outline: Paths64;
}

export interface CoverTile {
	/** What the tile was computed from: anything built on it depends on this. */
	fingerprint: string;
	/** How densely trees stand at each cell, 0 to 1. */
	canopy: Float32Array;
}

export type Cover = ReadonlyMap<string, CoverTile>;

const NO_COVER: Cover = new Map();

/**
 * How densely a tile's cover would stand if nothing about the ground held it back: what was
 * painted there, with its edges shaped. It reads the paint alone and is the costly part of a
 * tile, so it is kept while only the ground under it changes.
 */
interface Spread {
	/** What it was computed from: the paint near the tile, and how edges are shaped. */
	fingerprint: string;
	/** Density at each cell, 0 to 1. */
	density: Float32Array;
	/** The class painted at each cell: its place among the painted classes plus one, or zero for none. */
	owner: Uint8Array;
}

/** What is painted near a tile, as `windowDigest` tells it. */
type PaintNear = ReturnType<typeof windowDigest>;

/**
 * The painted classes as masks over the region, with what each tile reads of them. A stroke
 * that paints no cover leaves every outline the very object it was: the masks, as large as
 * the region, and every tile's digest of them are then kept.
 */
interface PaintedMasks {
	/** The region the masks lie on and how far a tile reads into them. */
	region: string;
	/** The outline each mask was drawn from. */
	outlines: Paths64[];
	masks: Uint8Array[];
	/** What is painted near each tile, by tile, where it has been asked for. */
	near: Map<string, PaintNear>;
}

/** Tile results from previous runs, reused when a tile's fingerprint matches. */
export class CoverCache {
	tiles = new Map<string, CoverTile>();
	spreads = new Map<string, Spread>();
	masks?: PaintedMasks;
	/** How many class masks were drawn: the rest were kept. */
	masksDrawn = 0;
	/** The whole result as last built: returned as is while nothing it reads has changed. */
	last?: { inputs: string; heights: Heights; cover: Cover };
	/** How many spreads were worked out: the rest were kept. */
	spreadsComputed = 0;
}

export interface CoverOptions {
	frame: WorldFrame;
	/** Cover fades in over this distance from the edge of what was painted. */
	edgeM: number;
	/** Cover thins out as the ground steepens to this slope (rise per run), and stops there. */
	steepest: number;
	/**
	 * The edge of cover wanders inward from what was painted by up to this far, in bays this
	 * long, so no area keeps the brush's outline. A thin stroke, with little room, hardly
	 * wanders: it stays covered.
	 */
	wanderM: number;
	wanderWavelengthM: number;
}

const EDGE_Z = 71.3;
/**
 * An edge wanders by at most this share of the room its cover has around it, where the room
 * is as large as is judged. With less room the share shrinks in proportion, so a thin stroke
 * stays covered.
 */
const WANDER_OF_ROOM = 0.3;
/** Cover fades in over at most this share of the room it has, so a thin stroke fills quickly. */
const EDGE_OF_ROOM = 0.35;
/** Cover starts to thin at this share of the steepest slope it stands on. */
const STEEP_FADE_FROM = 0.5;
/** The tiles a tile's slopes are read from: its own and the four beside it. */
const BESIDE: readonly (readonly [number, number])[] = [
	[0, 0],
	[-1, 0],
	[1, 0],
	[0, -1],
	[0, 1],
];

/** How much of a class's cover survives at a height: all of it low down, none above its limit. */
function atHeight(heightM: number, maxHeightM: number): number {
	if (maxHeightM <= 0) return 0;
	const from = maxHeightM * (1 - HEIGHT_FADE);
	return 1 - smoothstep((heightM - from) / (maxHeightM - from));
}

/** How the edge of cover is shaped, and how far around a tile that reads. */
interface EdgeShaping {
	edgeM: number;
	wanderM: number;
	wanderWavelengthM: number;
	/** Room is judged this many cells around a point. */
	roomCells: number;
	/** Cells a tile's window reaches beyond the tile on every side. */
	pad: number;
	seed: number;
}

/** The spread of the tile whose padded `window` holds these parts of the classes' masks. */
function spreadOf(
	window: Grid,
	windows: readonly Uint8Array[],
	classes: readonly CoverClass[],
	{ edgeM, wanderM, wanderWavelengthM, roomCells, pad, seed }: EdgeShaping,
	fingerprint: string,
): Spread {
	const cellM = window.cell;
	const roomCapM = roomCells * cellM;
	// Only the outer edge of all cover wanders and fades: where cover meets bare ground.
	// Inside it, neighboring classes meet without a gap.
	const everything = new Uint8Array(window.width * window.height);
	for (const mask of windows) {
		for (let at = 0; at < everything.length; at++) if (mask[at] === 1) everything[at] = 1;
	}
	const covered = depthInside(window, everything);
	const room = roomAround(window, covered, roomCells);
	const outer = new Float32Array(T * T);
	const owner = new Uint8Array(T * T);
	for (let lj = 0; lj < T; lj++) {
		for (let li = 0; li < T; li++) {
			const at = (lj + pad) * window.width + li + pad;
			const depthIn = covered[at] ?? 0;
			if (depthIn <= 0) continue;
			const x = (window.originI + pad + li + HALF) * cellM;
			const y = (window.originJ + pad + lj + HALF) * cellM;
			const roomM = room[at] ?? 0;
			const inside =
				depthIn -
				Math.min(wanderM, roomM * WANDER_OF_ROOM * (roomM / roomCapM)) *
					wanderShare(x, y, wanderWavelengthM, EDGE_Z, seed);
			const cell = lj * T + li;
			outer[cell] = smoothstep(inside / Math.min(edgeM, roomM * EDGE_OF_ROOM));
			// Classes never overlap, so at most one is painted here.
			owner[cell] = windows.findIndex((mask) => mask[at] === 1) + 1;
		}
	}
	// Classes nest by amount: a denser class rises out of a sparser one beside it over one
	// cell, so forest meets woodland with no seam.
	const members = classes
		.map((cls, index) => ({ cls, mask: windows[index] as Uint8Array }))
		.filter(({ mask }) => mask.includes(1))
		.sort((a, b) => a.cls.amount - b.cls.amount);
	const density = new Float32Array(T * T);
	members.forEach(({ cls }, rank) => {
		const atLeast = new Uint8Array(window.width * window.height);
		for (const { mask } of members.slice(rank)) {
			for (let at = 0; at < atLeast.length; at++) if (mask[at] === 1) atLeast[at] = 1;
		}
		const depth = depthInside(window, atLeast);
		const step = cls.amount - (members[rank - 1]?.cls.amount ?? 0);
		for (let lj = 0; lj < T; lj++) {
			for (let li = 0; li < T; li++) {
				const inside = depth[(lj + pad) * window.width + li + pad] ?? 0;
				if (inside <= 0) continue;
				const cell = lj * T + li;
				density[cell] =
					(density[cell] ?? 0) + step * Math.min(outer[cell] ?? 0, smoothstep(inside / cellM));
			}
		}
	});
	return { fingerprint, density, owner };
}

/**
 * A tile's cover as the ground lets it stand: its spread, thinned as the land climbs toward
 * each class's limit and steepens, and kept clear of watercourses.
 */
function onGround(
	spread: Spread,
	classes: readonly CoverClass[],
	ground: { heights: Float32Array; clear?: Float32Array },
	/** The ground's height at a cell of the tile, or of the tile beside it past a side. */
	heightOf: (li: number, lj: number) => number,
	steepest: number,
	cellM: number,
): Float32Array {
	const canopy = new Float32Array(T * T);
	for (let lj = 0; lj < T; lj++) {
		for (let li = 0; li < T; li++) {
			const cell = lj * T + li;
			const density = spread.density[cell] ?? 0;
			if (density <= 0) continue;
			const east = (heightOf(li + 1, lj) - heightOf(li - 1, lj)) / (2 * cellM);
			const south = (heightOf(li, lj + 1) - heightOf(li, lj - 1)) / (2 * cellM);
			const slope = Math.sqrt(east * east + south * south);
			const onSlope = 1 - smoothstep((slope / steepest - STEEP_FADE_FROM) / (1 - STEEP_FADE_FROM));
			// The class painted at the cell decides how high its cover may climb.
			const limitM = classes[(spread.owner[cell] ?? 0) - 1]?.maxHeightM ?? 0;
			const allowed =
				atHeight(ground.heights[cell] ?? 0, limitM) * onSlope * (ground.clear?.[cell] ?? 1);
			// Both factors as the tile holds them, single precision, so a kept spread gives the
			// very numbers a fresh one would.
			canopy[cell] = density * Math.fround(allowed);
		}
	}
	return canopy;
}

export function coverTiles(
	heights: Heights,
	classes: readonly CoverClass[],
	options: CoverOptions,
	cache: CoverCache,
): Cover {
	const painted = classes.filter((cls) => cls.outline.length > 0);
	if (painted.length === 0) {
		cache.tiles.clear();
		cache.spreads.clear();
		cache.masks = undefined;
		cache.last = undefined;
		return NO_COVER;
	}
	const { frame, edgeM, steepest, wanderM, wanderWavelengthM } = options;
	const key = JSON.stringify({
		edgeM,
		steepest,
		wanderM,
		wanderWavelengthM,
		frame,
		classes: painted.map(({ amount, maxHeightM }) => ({ amount, maxHeightM })),
	});
	// The key is long: tiles are fingerprinted with its digest, worked out once.
	const keyDigest = new Fingerprint().addString(key).digest();
	const inputs = new Fingerprint().addString(key);
	for (const { outline } of painted) addPaths(inputs, outline);
	const inputsKey = inputs.digest();
	if (cache.last?.inputs === inputsKey && cache.last.heights === heights) return cache.last.cover;

	const cellM = heights.cellM;
	const tileM = cellM * T;
	// Room is judged as far around a point as it takes for the wander and the edge's fade to
	// reach their full size.
	const roomCells = Math.max(
		1,
		Math.ceil(Math.max(wanderM / WANDER_OF_ROOM, edgeM / EDGE_OF_ROOM) / cellM),
	);
	const pad =
		Math.max(Math.ceil((edgeM + wanderM) / cellM), roomPadCells(roomCells)) + PAD_EXTRA_CELLS;
	const shaping: EdgeShaping = {
		edgeM,
		wanderM,
		wanderWavelengthM,
		roomCells,
		pad,
		seed: hashString('cover/edge', frame.seed),
	};
	const bounds = getBoundsPaths(painted.flatMap((cls) => cls.outline));
	const toTile = (units: number) => Math.floor((units * frame.quantumM) / tileM);
	const first = { ti: toTile(bounds.left), tj: toTile(bounds.top) };
	const last = { ti: toTile(bounds.right), tj: toTile(bounds.bottom) };
	const region: Grid = {
		cell: cellM,
		originI: first.ti * T - pad,
		originJ: first.tj * T - pad,
		// Whole words wide, so each tile's part of the masks can be digested where it lies.
		width: wholeWords((last.ti - first.ti + 1) * T + pad * 2),
		height: (last.tj - first.tj + 1) * T + pad * 2,
	};
	const regionKey = `${cellM}:${region.originI},${region.originJ},${region.width},${region.height}:${pad}`;
	const held = cache.masks?.region === regionKey ? cache.masks : undefined;
	let kept = held !== undefined && held.outlines.length === painted.length;
	const masks = painted.map((cls, index) => {
		const mask = held?.outlines[index] === cls.outline ? held.masks[index] : undefined;
		if (mask) return mask;
		kept = false;
		cache.masksDrawn += 1;
		return rasterize(region, pathsToRings(cls.outline, frame.quantumM));
	});
	const near = kept && held ? held.near : new Map<string, PaintNear>();
	cache.masks = { region: regionKey, outlines: painted.map((cls) => cls.outline), masks, near };
	const words = masks.map(maskWords);
	const read = groundReader(heights);
	const cover = new Map<string, CoverTile>();
	for (let tj = first.tj; tj <= last.tj; tj++) {
		for (let ti = first.ti; ti <= last.ti; ti++) {
			const id = tileKey(ti, tj);
			const ground = heights.tiles.get(id);
			if (!ground) continue;
			const window: Grid = {
				cell: cellM,
				originI: ti * T - pad,
				originJ: tj * T - pad,
				width: T + pad * 2,
				height: T + pad * 2,
			};
			let paintedNear = near.get(id);
			if (!paintedNear) {
				paintedNear = windowDigest(region, words, window);
				near.set(id, paintedNear);
			}
			if (!paintedNear.any) continue;
			const paint = new Fingerprint()
				.addString(keyDigest)
				.add(paintedNear.a)
				.add(paintedNear.b)
				.digest();
			const fingerprint = new Fingerprint().addString(paint);
			// Slopes along a tile's sides read the first cells of the tiles beside it.
			for (const [di, dj] of BESIDE) {
				fingerprint.addString(heights.tiles.get(tileKey(ti + di, tj + dj))?.fingerprint ?? '');
			}
			const digest = fingerprint.digest();
			const known = cache.tiles.get(id);
			if (known?.fingerprint === digest) {
				cover.set(id, known);
				continue;
			}
			let spread = cache.spreads.get(id);
			if (spread?.fingerprint !== paint) {
				const windows = masks.map((mask) => cropGrid(region, mask, window));
				spread = spreadOf(window, windows, painted, shaping, paint);
				cache.spreads.set(id, spread);
				cache.spreadsComputed += 1;
			}
			const heightOf = (li: number, lj: number) =>
				li >= 0 && li < T && lj >= 0 && lj < T
					? (ground.heights[lj * T + li] ?? 0)
					: read.heightAt((ti * T + li + HALF) * cellM, (tj * T + lj + HALF) * cellM);
			const tile: CoverTile = {
				fingerprint: digest,
				canopy: onGround(spread, painted, ground, heightOf, steepest, cellM),
			};
			cache.tiles.set(id, tile);
			cover.set(id, tile);
		}
	}
	for (const id of cache.tiles.keys()) if (!cover.has(id)) cache.tiles.delete(id);
	for (const id of cache.spreads.keys()) if (!cover.has(id)) cache.spreads.delete(id);
	cache.last = { inputs: inputsKey, heights, cover };
	return cover;
}
