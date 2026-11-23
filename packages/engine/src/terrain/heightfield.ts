// The base heightfield h0 (DATA_MODEL §6, step 2): heights in meters on a world-anchored grid.
// Land rises gently inland from the natural coast with a slow swell; each relief class raises
// a massif from its (roughened) edge, carved into ridges by ridged noise, whose sharp crests
// are where the tilted view folds out of sight and draws its outlines. Water is flat at zero.
//
// Computed in tiles: a tile reads only the coast and relief outlines within a padding that
// covers the farthest any of them reaches, so it is fingerprinted and recomputed only when
// those change.
import type { ReliefClass, TerrainGenerator } from '@map/packs';
import { Fingerprint, hashString, noise3 } from '@map/shared';
import { getBoundsPaths, type Paths64 } from 'clipper2-ts';
import { pathsToRings, type WorldFrame } from '../geometry';
import { type Grid, rasterize, signedDistance } from '../grid';
import { smoothstep } from '../math';

export const TERRAIN_TILE_CELLS = 64;
const PAD_EXTRA_CELLS = 2;
const LOWLAND_Z = 61.7;
const RIDGE_Z = 83.3;
const RIDGE_LACUNARITY = 2;
/** Each ridge octave weighs this much of the one before: crests stay sharp, slopes stay rough. */
const RIDGE_GAIN = 0.5;
const MAX_RIDGE_OCTAVES = 8;

export interface ReliefArea {
	cls: ReliefClass;
	/** The class's natural outline on land, in world units. */
	outline: Paths64;
}

export interface HeightInput {
	/** The natural coastline, in world units. */
	land: Paths64;
	relief: readonly ReliefArea[];
	generator: TerrainGenerator;
	frame: WorldFrame;
	metersPerMm: number;
}

function tileKey(ti: number, tj: number): string {
	return `${ti},${tj}`;
}

/** Tile indexes fit in 20 bits on any world, so (ti, tj) packs into one exact number. */
const INDEX_OFFSET = 2 ** 19;
const INDEX_STRIDE = 2 ** 20;

function packedKey(ti: number, tj: number): number {
	return (ti + INDEX_OFFSET) * INDEX_STRIDE + (tj + INDEX_OFFSET);
}

/** Heights in meters on a world-anchored grid; zero (water level) outside computed tiles. */
export class Heightfield {
	private readonly byIndex = new Map<number, Float32Array>();

	constructor(
		readonly cellM: number,
		private readonly tiles: ReadonlyMap<string, Float32Array>,
		/** The fingerprint each tile was computed from: views built on a tile depend on it. */
		readonly fingerprints: ReadonlyMap<string, string>,
	) {
		for (const [key, heights] of tiles) {
			const [ti = 0, tj = 0] = key.split(',').map(Number);
			this.byIndex.set(packedKey(ti, tj), heights);
		}
	}

	/** Height at cell (i, j), whose center is ((i + 0.5) * cell, (j + 0.5) * cell). */
	at(i: number, j: number): number {
		const ti = Math.floor(i / TERRAIN_TILE_CELLS);
		const tj = Math.floor(j / TERRAIN_TILE_CELLS);
		const tile = this.byIndex.get(packedKey(ti, tj));
		if (!tile) return 0;
		const li = i - ti * TERRAIN_TILE_CELLS;
		const lj = j - tj * TERRAIN_TILE_CELLS;
		return tile[lj * TERRAIN_TILE_CELLS + li] ?? 0;
	}

	/** Bilinear height at a world point. */
	sample(x: number, y: number): number {
		const gx = x / this.cellM - 0.5;
		const gy = y / this.cellM - 0.5;
		const i = Math.floor(gx);
		const j = Math.floor(gy);
		const fx = gx - i;
		const fy = gy - j;
		const top = this.at(i, j) * (1 - fx) + this.at(i + 1, j) * fx;
		const bottom = this.at(i, j + 1) * (1 - fx) + this.at(i + 1, j + 1) * fx;
		return top * (1 - fy) + bottom * fy;
	}

	/** The tiles that hold land, as (ti, tj) indexes. */
	tileIndexes(): [number, number][] {
		return [...this.tiles.keys()].map((key) => {
			const [ti = 0, tj = 0] = key.split(',').map(Number);
			return [ti, tj];
		});
	}

	fingerprintOf(ti: number, tj: number): string {
		return this.fingerprints.get(tileKey(ti, tj)) ?? '';
	}
}

/** Tile results from previous runs, reused when a tile's fingerprint matches. */
export class HeightCache {
	tiles = new Map<string, { fingerprint: string; heights: Float32Array }>();
	computed = 0;
	reused = 0;
}

/**
 * Multifractal noise in [0, 1]. Sharp: ridged, with crests where the noise crosses zero.
 * Rounded: billowed, with soft tops and creases only in the valleys between them.
 */
function ridges(
	x: number,
	y: number,
	wavelengthM: number,
	finestM: number,
	seed: number,
	crests: ReliefClass['crests'],
): number {
	let sum = 0;
	let norm = 0;
	let weight = 1;
	let wavelength = wavelengthM;
	for (let octave = 0; octave < MAX_RIDGE_OCTAVES && wavelength >= finestM; octave++) {
		const n = Math.abs(noise3(x / wavelength, y / wavelength, RIDGE_Z + octave, seed + octave));
		const ridge = (1 - n) * (1 - n);
		const crest = crests === 'sharp' ? ridge * ridge : n;
		sum += weight * crest;
		norm += weight;
		weight *= RIDGE_GAIN;
		wavelength /= RIDGE_LACUNARITY;
	}
	return norm > 0 ? sum / norm : 0;
}

interface ReliefPlan {
	area: ReliefArea;
	seed: number;
}

/** Masks of the land and each relief class over the whole region, at the heightfield's cells. */
interface RegionMasks {
	grid: Grid;
	land: Uint8Array;
	relief: Uint8Array[];
}

function windowOf(masks: RegionMasks, mask: Uint8Array, window: Grid): Uint8Array {
	const out = new Uint8Array(window.width * window.height);
	const { grid } = masks;
	for (let j = 0; j < window.height; j++) {
		const from = (window.originJ - grid.originJ + j) * grid.width + (window.originI - grid.originI);
		out.set(mask.subarray(from, from + window.width), j * window.width);
	}
	return out;
}

function computeTile(
	window: Grid,
	masks: RegionMasks,
	plans: readonly ReliefPlan[],
	input: HeightInput,
): Float32Array {
	const { generator, frame, metersPerMm } = input;
	const pad = (window.width - TERRAIN_TILE_CELLS) / 2;
	// A window entirely on land is everywhere far inland; a class absent from it adds nothing.
	const landWindow = windowOf(masks, masks.land, window);
	const coast = landWindow.includes(0)
		? signedDistance(window, landWindow)
		: new Float64Array(landWindow.length).fill(generator.landRiseDistanceM);
	const inside = plans.map((_, index) => {
		const classWindow = windowOf(masks, masks.relief[index] ?? new Uint8Array(), window);
		return classWindow.includes(1) ? signedDistance(window, classWindow) : undefined;
	});
	const finestM = generator.finestRidgeMm * metersPerMm;
	const lowlandSeed = hashString('terrain/lowland', frame.seed);
	const heights = new Float32Array(TERRAIN_TILE_CELLS * TERRAIN_TILE_CELLS);
	for (let lj = 0; lj < TERRAIN_TILE_CELLS; lj++) {
		for (let li = 0; li < TERRAIN_TILE_CELLS; li++) {
			const k = (lj + pad) * window.width + li + pad;
			const toCoast = coast[k] ?? 0;
			if (toCoast <= 0) continue;
			const x = (window.originI + li + pad + 0.5) * window.cell;
			const y = (window.originJ + lj + pad + 0.5) * window.cell;
			const inland = smoothstep(toCoast / generator.landRiseDistanceM);
			const swell = noise3(
				x / generator.lowlandWavelengthM,
				y / generator.lowlandWavelengthM,
				LOWLAND_Z,
				lowlandSeed,
			);
			let height = inland * (generator.landRiseM + generator.lowlandNoiseM * swell);
			plans.forEach((plan, index) => {
				const depth = inside[index]?.[k] ?? 0;
				if (depth <= 0) return;
				const { cls } = plan.area;
				const massif = smoothstep(depth / cls.rampM);
				const shape = ridges(x, y, cls.ridgeWavelengthM, finestM, plan.seed, cls.crests);
				height += cls.peakM * massif * (1 - cls.ruggedness + cls.ruggedness * shape);
			});
			heights[lj * TERRAIN_TILE_CELLS + li] = Math.max(0, height);
		}
	}
	return heights;
}

const CELLS_PER_WORD = 4;

/**
 * Fingerprint of a tile's own cells in every mask, read four cells to a 32-bit word. Only a
 * cache key on this machine, so byte order doesn't matter.
 */
function coreFingerprint(
	masks: RegionMasks,
	words: Uint32Array[],
	ti: number,
	tj: number,
): { digest: string; land: boolean } {
	const { grid } = masks;
	const fingerprint = new Fingerprint();
	let land = false;
	const rowWords = TERRAIN_TILE_CELLS / CELLS_PER_WORD;
	words.forEach((mask, index) => {
		for (let lj = 0; lj < TERRAIN_TILE_CELLS; lj++) {
			const cell =
				(tj * TERRAIN_TILE_CELLS + lj - grid.originJ) * grid.width +
				ti * TERRAIN_TILE_CELLS -
				grid.originI;
			const from = cell / CELLS_PER_WORD;
			for (let w = 0; w < rowWords; w++) {
				const word = mask[from + w] ?? 0;
				if (word !== 0 && index === 0) land = true;
				fingerprint.add(word);
			}
		}
	});
	return { digest: fingerprint.digest(), land };
}

/** The tallest the terrain can stand: bounds how far the tilted view lifts anything. */
export function maxHeightM(generator: TerrainGenerator, relief: readonly ReliefClass[]): number {
	const tallestRelief = relief.reduce((max, cls) => Math.max(max, cls.peakM), 0);
	return generator.landRiseM + generator.lowlandNoiseM + tallestRelief;
}

export function heightfield(input: HeightInput, cache: HeightCache): Heightfield {
	const { land, relief, generator, frame, metersPerMm } = input;
	const cellM = generator.cellMm * metersPerMm;
	const tiles = new Map<string, Float32Array>();
	const fingerprints = new Map<string, string>();
	if (land.length === 0) {
		cache.tiles.clear();
		return new Heightfield(cellM, tiles, fingerprints);
	}
	const reachM = Math.max(generator.landRiseDistanceM, ...relief.map(({ cls }) => cls.rampM));
	const padCells = Math.ceil(reachM / cellM) + PAD_EXTRA_CELLS;
	const reachTiles = Math.ceil(padCells / TERRAIN_TILE_CELLS);
	const plans: ReliefPlan[] = [...relief]
		.sort((a, b) => (a.cls.id < b.cls.id ? -1 : a.cls.id > b.cls.id ? 1 : 0))
		.map((area) => ({ area, seed: hashString(`terrain/${area.cls.id}`, frame.seed) }));
	const key = JSON.stringify({
		generator,
		frame,
		metersPerMm,
		classes: plans.map((p) => p.area.cls),
	});

	const tileM = cellM * TERRAIN_TILE_CELLS;
	const bounds = getBoundsPaths(land);
	const first = {
		ti: Math.floor((bounds.left * frame.quantumM) / tileM),
		tj: Math.floor((bounds.top * frame.quantumM) / tileM),
	};
	const last = {
		ti: Math.floor((bounds.right * frame.quantumM) / tileM),
		tj: Math.floor((bounds.bottom * frame.quantumM) / tileM),
	};
	const margin = reachTiles + 1;
	const grid: Grid = {
		cell: cellM,
		originI: (first.ti - margin) * TERRAIN_TILE_CELLS,
		originJ: (first.tj - margin) * TERRAIN_TILE_CELLS,
		width: (last.ti - first.ti + 1 + margin * 2) * TERRAIN_TILE_CELLS,
		height: (last.tj - first.tj + 1 + margin * 2) * TERRAIN_TILE_CELLS,
	};
	const masks: RegionMasks = {
		grid,
		land: rasterize(grid, pathsToRings(land, frame.quantumM)),
		relief: plans.map((plan) => rasterize(grid, pathsToRings(plan.area.outline, frame.quantumM))),
	};
	const words = [masks.land, ...masks.relief].map((mask) => new Uint32Array(mask.buffer));
	const cores = new Map<string, { digest: string; land: boolean }>();
	for (let tj = first.tj - reachTiles; tj <= last.tj + reachTiles; tj++) {
		for (let ti = first.ti - reachTiles; ti <= last.ti + reachTiles; ti++) {
			cores.set(tileKey(ti, tj), coreFingerprint(masks, words, ti, tj));
		}
	}
	for (let tj = first.tj; tj <= last.tj; tj++) {
		for (let ti = first.ti; ti <= last.ti; ti++) {
			const id = tileKey(ti, tj);
			if (!cores.get(id)?.land) continue;
			const fingerprint = new Fingerprint().addString(key).add(ti).add(tj);
			for (let dj = -reachTiles; dj <= reachTiles; dj++) {
				for (let di = -reachTiles; di <= reachTiles; di++) {
					fingerprint.addString(cores.get(tileKey(ti + di, tj + dj))?.digest ?? '');
				}
			}
			const digest = fingerprint.digest();
			let entry = cache.tiles.get(id);
			if (entry && entry.fingerprint === digest) {
				cache.reused += 1;
			} else {
				const window: Grid = {
					cell: cellM,
					originI: ti * TERRAIN_TILE_CELLS - padCells,
					originJ: tj * TERRAIN_TILE_CELLS - padCells,
					width: TERRAIN_TILE_CELLS + padCells * 2,
					height: TERRAIN_TILE_CELLS + padCells * 2,
				};
				entry = { fingerprint: digest, heights: computeTile(window, masks, plans, input) };
				cache.tiles.set(id, entry);
				cache.computed += 1;
			}
			tiles.set(id, entry.heights);
			fingerprints.set(id, digest);
		}
	}
	for (const id of cache.tiles.keys()) if (!tiles.has(id)) cache.tiles.delete(id);
	return new Heightfield(cellM, tiles, fingerprints);
}
