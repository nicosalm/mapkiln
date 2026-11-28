// The natural outline of painted land, after mapgen4's coastlines: the zero contour of signed
// distance to the painted edge plus corridor-scaled noise in a band around it. The edges of
// painted relief and cover are roughened by themselves (`natural-edge.ts`): inward only.
//
// The field is computed in world-anchored tiles. A tile's values depend only on the land mask
// and edge samples within a fixed padding, so each tile is fingerprinted and recomputed only
// when that neighborhood changes: editing one bay recomputes only the tiles around it.
import type { SurfaceGenerator } from '@map/packs';
import type { Bounds, Ring } from '@map/scene';
import { Fingerprint } from '@map/shared';
import { area, type Paths64 } from 'clipper2-ts';
import { contourRings, type UniformBlocks } from './contour';
import { distance, pathsToRings, ringToPath, type WorldFrame } from './geometry';
import {
	cellX,
	cellY,
	cropGrid,
	type Grid,
	maskWords,
	rasterize,
	signedDistance,
	wholeWords,
	windowDigest,
} from './grid';
import { coastNoise, octaveLadder } from './outline-noise';
import { opForSource } from './surface';

const CHAIKIN_NEAR = 0.25;
const CHAIKIN_FAR = 0.75;
const BUCKET_KEY_STRIDE = 2 ** 21;
const BUCKET_KEY_OFFSET = 2 ** 20;
const SAMPLES_PER_BLEND_RADIUS = 4;
/** Corridor blending is smooth over the blend radius, so a coarse lattice plus bilinear lookup suffices. */
const LATTICE_PER_BLEND_RADIUS = 2;
const LATTICE_DIAGONAL = Math.SQRT2;
const TILE_CELLS = 128;
/** A tile notes the sign of its values in blocks this many cells wide, for the contour to skip. */
const BLOCK_CELLS = 16;
const TILE_BLOCKS = TILE_CELLS / BLOCK_CELLS;
const EXTRA_PAD_CELLS = 2;
const ROUGHNESS_PRECISION = 1000;

export interface OutlineOptions {
	frame: WorldFrame;
	metersPerMm: number;
	generator: SurfaceGenerator;
	/** Area the map shows; land beyond it (plus the noise band) is cut at its edge. */
	extent: Bounds;
}

/** What the outline needs from each painted op: its precision and roughness. */
export interface OutlineOp {
	corridorM: number;
	roughness: number;
}

/**
 * The noise worked out at the cells of a tile, with the corridor each was worked out for. It
 * belongs to the place and the corridor alone, so a cell whose corridor a change leaves as it
 * was has its noise as it was: a stroke works the noise out again only near itself.
 */
interface TileNoise {
	/** How the noise is made: the generator, the scale and the seed, as a digest. */
	key: string;
	/** The corridor at each cell when its noise was last worked out; not a number where it never was. */
	corridor: Float64Array;
	value: Float64Array;
}

interface OutlineTile {
	fingerprint: string;
	values: Float64Array;
	signs: Int8Array;
	noise?: TileNoise;
}

/** Tile values from previous runs, keyed by tile; reused when a tile's fingerprint matches. */
export class OutlineCache {
	tiles = new Map<string, OutlineTile>();
	/** The finished outline, kept while the region and every tile under it are unchanged. */
	last?: { key: string; outline: Paths64 };
	computed = 0;
	/** How many cells had their noise worked out: the rest of each computed tile kept theirs. */
	noised = 0;
}

/** Field constants that depend only on the generator and scale, never on the strokes. */
interface FieldConstants {
	cell: number;
	maxCorridor: number;
	maxAmplitude: number;
	blendRadius: number;
	latticeSpacing: number;
	kernelRadius: number;
	padCells: number;
	sampleReach: number;
	ladder: number[];
	key: string;
}

function fieldCellM(generator: SurfaceGenerator, metersPerMm: number): number {
	return generator.finestWavelengthMm * metersPerMm * generator.gridOfFinest;
}

/** The narrowest stroke, in meters, that keeps its shape on a map at this scale. */
export function finestStrokeM(generator: SurfaceGenerator, metersPerMm: number): number {
	return fieldCellM(generator, metersPerMm) * generator.finestStrokeOfGrid;
}

function fieldConstants({ frame, metersPerMm, generator }: OutlineOptions): FieldConstants {
	const cell = fieldCellM(generator, metersPerMm);
	const maxCorridor = generator.corridorMaxMm * metersPerMm;
	const maxAmplitude = maxCorridor * generator.amplitudeOfCorridor * generator.roughnessMax;
	const blendRadius = Math.max(maxCorridor * generator.blendOfCorridor, cell * 2);
	const latticeSpacing = blendRadius / LATTICE_PER_BLEND_RADIUS;
	// Every lattice node a band cell interpolates from must see some edge samples.
	const kernelRadius = blendRadius + maxAmplitude + latticeSpacing * LATTICE_DIAGONAL;
	const padCells = Math.ceil(maxAmplitude / cell) + EXTRA_PAD_CELLS;
	return {
		cell,
		maxCorridor,
		maxAmplitude,
		blendRadius,
		latticeSpacing,
		kernelRadius,
		padCells,
		sampleReach: kernelRadius + latticeSpacing * 2,
		ladder: octaveLadder(
			generator,
			generator.finestWavelengthMm * metersPerMm,
			maxCorridor * generator.baseWavelengthOfCorridor,
		),
		key: new Fingerprint().addString(JSON.stringify({ generator, metersPerMm, frame })).digest(),
	};
}

function bucketKey(bx: number, by: number): number {
	return (bx + BUCKET_KEY_OFFSET) * BUCKET_KEY_STRIDE + (by + BUCKET_KEY_OFFSET);
}

/** Points along the painted edge, each with the corridor and roughness of the stroke it came from. */
interface BoundarySamples {
	x: Float64Array;
	y: Float64Array;
	corridor: Float64Array;
	roughness: Float64Array;
}

function boundarySamples(
	land: Paths64,
	ops: readonly OutlineOp[],
	frame: WorldFrame,
	spacing: number,
	constants: FieldConstants,
	generator: SurfaceGenerator,
): BoundarySamples {
	const x: number[] = [];
	const y: number[] = [];
	const corridors: number[] = [];
	const roughnesses: number[] = [];
	for (const path of land) {
		for (let i = 0; i < path.length; i++) {
			const a = path[i];
			const b = path[(i + 1) % path.length];
			if (!a || !b) continue;
			const op = opForSource(ops, a.z) ?? ops[0];
			const corridor = Math.min(op?.corridorM ?? 0, constants.maxCorridor);
			const roughness = Math.min(op?.roughness ?? 0, generator.roughnessMax);
			const ax = a.x * frame.quantumM;
			const ay = a.y * frame.quantumM;
			const dx = b.x * frame.quantumM - ax;
			const dy = b.y * frame.quantumM - ay;
			const steps = Math.max(1, Math.ceil(distance(dx, dy) / spacing));
			for (let step = 0; step < steps; step++) {
				x.push(ax + (dx * step) / steps);
				y.push(ay + (dy * step) / steps);
				corridors.push(corridor);
				roughnesses.push(roughness);
			}
		}
	}
	return {
		x: Float64Array.from(x),
		y: Float64Array.from(y),
		corridor: Float64Array.from(corridors),
		roughness: Float64Array.from(roughnesses),
	};
}

/**
 * Edge samples sorted into square buckets, each bucket's samples in the order they were given.
 * A scan visits buckets west to east, each column north to south: sums over the samples
 * around a point are added up in that one order, whatever else the map holds.
 */
class SampleIndex {
	private readonly i0: number;
	private readonly j0: number;
	private readonly wide: number;
	private readonly high: number;
	/** Where each bucket's samples begin in `members`: buckets column by column. */
	private readonly start: Int32Array;
	private readonly members: Int32Array;

	constructor(
		readonly samples: BoundarySamples,
		private readonly size: number,
	) {
		const { x, y } = samples;
		let minI = 0;
		let maxI = -1;
		let minJ = 0;
		let maxJ = -1;
		for (let k = 0; k < x.length; k++) {
			const i = Math.floor((x[k] ?? 0) / size);
			const j = Math.floor((y[k] ?? 0) / size);
			if (maxI < minI) {
				minI = i;
				maxI = i;
				minJ = j;
				maxJ = j;
			}
			minI = Math.min(minI, i);
			maxI = Math.max(maxI, i);
			minJ = Math.min(minJ, j);
			maxJ = Math.max(maxJ, j);
		}
		this.i0 = minI;
		this.j0 = minJ;
		this.wide = maxI - minI + 1;
		this.high = maxJ - minJ + 1;
		const bucketOf = (k: number) =>
			(Math.floor((x[k] ?? 0) / size) - minI) * this.high + Math.floor((y[k] ?? 0) / size) - minJ;
		this.start = new Int32Array(this.wide * this.high + 1);
		for (let k = 0; k < x.length; k++) {
			this.start[bucketOf(k) + 1] = (this.start[bucketOf(k) + 1] ?? 0) + 1;
		}
		for (let b = 1; b < this.start.length; b++) {
			this.start[b] = (this.start[b] ?? 0) + (this.start[b - 1] ?? 0);
		}
		this.members = new Int32Array(x.length);
		const filled = Int32Array.from(this.start);
		for (let k = 0; k < x.length; k++) {
			const bucket = bucketOf(k);
			this.members[filled[bucket] ?? 0] = k;
			filled[bucket] = (filled[bucket] ?? 0) + 1;
		}
	}

	/** Visits every sample inside the bounds, by its place among the samples. */
	forEachWithin(bounds: Bounds, visit: (sample: number) => void): void {
		const { x, y } = this.samples;
		const fromI = Math.max(0, Math.floor(bounds.minX / this.size) - this.i0);
		const toI = Math.min(this.wide - 1, Math.floor(bounds.maxX / this.size) - this.i0);
		const fromJ = Math.max(0, Math.floor(bounds.minY / this.size) - this.j0);
		const toJ = Math.min(this.high - 1, Math.floor(bounds.maxY / this.size) - this.j0);
		for (let i = fromI; i <= toI; i++) {
			for (let j = fromJ; j <= toJ; j++) {
				const bucket = i * this.high + j;
				const end = this.start[bucket + 1] ?? 0;
				for (let at = this.start[bucket] ?? 0; at < end; at++) {
					const sample = this.members[at] ?? 0;
					const sx = x[sample] ?? 0;
					const sy = y[sample] ?? 0;
					if (sx >= bounds.minX && sx <= bounds.maxX && sy >= bounds.minY && sy <= bounds.maxY) {
						visit(sample);
					}
				}
			}
		}
	}

	/** Smooth corridor and roughness at a point: a kernel-weighted average of the edge samples near it. */
	corridorAt(radius: number, px: number, py: number): { corridor: number; roughness: number } {
		const { x, y, corridor: corridors, roughness: roughnesses } = this.samples;
		const radiusSquared = radius * radius;
		const minX = px - radius;
		const maxX = px + radius;
		const minY = py - radius;
		const maxY = py + radius;
		let weightSum = 0;
		let corridor = 0;
		let roughness = 0;
		const fromI = Math.max(0, Math.floor(minX / this.size) - this.i0);
		const toI = Math.min(this.wide - 1, Math.floor(maxX / this.size) - this.i0);
		const fromJ = Math.max(0, Math.floor(minY / this.size) - this.j0);
		const toJ = Math.min(this.high - 1, Math.floor(maxY / this.size) - this.j0);
		for (let i = fromI; i <= toI; i++) {
			for (let j = fromJ; j <= toJ; j++) {
				const bucket = i * this.high + j;
				const end = this.start[bucket + 1] ?? 0;
				for (let at = this.start[bucket] ?? 0; at < end; at++) {
					const sample = this.members[at] ?? 0;
					const sx = x[sample] ?? 0;
					const sy = y[sample] ?? 0;
					if (sx < minX || sx > maxX || sy < minY || sy > maxY) continue;
					const r2 = (sx - px) ** 2 + (sy - py) ** 2;
					if (r2 >= radiusSquared) continue;
					const falloff = 1 - r2 / radiusSquared;
					const w = falloff * falloff;
					weightSum += w;
					corridor += w * (corridors[sample] ?? 0);
					roughness += w * (roughnesses[sample] ?? 0);
				}
			}
		}
		return weightSum === 0
			? { corridor: 0, roughness: 0 }
			: { corridor: corridor / weightSum, roughness: roughness / weightSum };
	}
}

/**
 * The corridor field on a world-anchored lattice with bilinear lookup. Nodes are evaluated
 * lazily: only the few near the coast are ever needed.
 */
function coarseLattice(
	spacing: number,
	field: (x: number, y: number) => { corridor: number; roughness: number },
) {
	const nodes = new Map<number, { corridor: number; roughness: number }>();
	const node = (c: number, r: number) => {
		const key = bucketKey(c, r);
		let value = nodes.get(key);
		if (!value) {
			value = field(c * spacing, r * spacing);
			nodes.set(key, value);
		}
		return value;
	};
	return (x: number, y: number) => {
		const gx = x / spacing;
		const gy = y / spacing;
		const c = Math.floor(gx);
		const r = Math.floor(gy);
		const fc = gx - c;
		const fr = gy - r;
		const a = node(c, r);
		const b = node(c + 1, r);
		const d = node(c, r + 1);
		const e = node(c + 1, r + 1);
		const mix = (pa: number, pb: number, pd: number, pe: number) =>
			(pa + (pb - pa) * fc) * (1 - fr) + (pd + (pe - pd) * fc) * fr;
		return {
			corridor: mix(a.corridor, b.corridor, d.corridor, e.corridor),
			roughness: mix(a.roughness, b.roughness, d.roughness, e.roughness),
		};
	};
}

function landBounds(land: Paths64, quantumM: number): Bounds | undefined {
	let bounds: Bounds | undefined;
	for (const path of land) {
		for (const p of path) {
			const x = p.x * quantumM;
			const y = p.y * quantumM;
			bounds = bounds
				? {
						minX: Math.min(bounds.minX, x),
						minY: Math.min(bounds.minY, y),
						maxX: Math.max(bounds.maxX, x),
						maxY: Math.max(bounds.maxY, y),
					}
				: { minX: x, minY: y, maxX: x, maxY: y };
		}
	}
	return bounds;
}

/** Corner cutting on a closed ring: softens grid-scale kinks so the coast reads as a pen line. */
export function chaikin(ring: Ring, passes: number): Ring {
	let current = ring;
	for (let pass = 0; pass < passes; pass++) {
		const n = current.length / 2;
		const out = new Float64Array(n * 4);
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n;
			const ax = current[i * 2] ?? 0;
			const ay = current[i * 2 + 1] ?? 0;
			const bx = current[j * 2] ?? 0;
			const by = current[j * 2 + 1] ?? 0;
			out[i * 4] = ax + (bx - ax) * CHAIKIN_NEAR;
			out[i * 4 + 1] = ay + (by - ay) * CHAIKIN_NEAR;
			out[i * 4 + 2] = ax + (bx - ax) * CHAIKIN_FAR;
			out[i * 4 + 3] = ay + (by - ay) * CHAIKIN_FAR;
		}
		current = out;
	}
	return current;
}

/** The tile-aligned grid covering painted land plus the noise band, cut at the extent. */
function regionGrid(painted: Bounds, extent: Bounds, constants: FieldConstants): Grid | undefined {
	const { cell, maxAmplitude } = constants;
	const margin = maxAmplitude + cell * EXTRA_PAD_CELLS;
	const minX = Math.max(painted.minX, extent.minX) - margin;
	const minY = Math.max(painted.minY, extent.minY) - margin;
	const maxX = Math.min(painted.maxX, extent.maxX) + margin;
	const maxY = Math.min(painted.maxY, extent.maxY) + margin;
	if (minX >= maxX || minY >= maxY) return undefined;
	const tile = cell * TILE_CELLS;
	const originI = Math.floor(minX / tile) * TILE_CELLS;
	const originJ = Math.floor(minY / tile) * TILE_CELLS;
	const endI = Math.ceil(maxX / tile) * TILE_CELLS;
	const endJ = Math.ceil(maxY / tile) * TILE_CELLS;
	return { cell, originI, originJ, width: endI - originI, height: endJ - originJ };
}

/** The samples near a tile, added to its fingerprint: every one that its lattice can read. */
function addSamples(
	fingerprint: Fingerprint,
	window: Grid,
	samples: SampleIndex,
	constants: FieldConstants,
): void {
	const tileMinI = window.originI + constants.padCells;
	const tileMinJ = window.originJ + constants.padCells;
	const reach = {
		minX: tileMinI * constants.cell - constants.sampleReach,
		minY: tileMinJ * constants.cell - constants.sampleReach,
		maxX: (tileMinI + TILE_CELLS) * constants.cell + constants.sampleReach,
		maxY: (tileMinJ + TILE_CELLS) * constants.cell + constants.sampleReach,
	};
	const { x, y, corridor, roughness } = samples.samples;
	samples.forEachWithin(reach, (sample) => {
		fingerprint
			.add(Math.round(x[sample] ?? 0))
			.add(Math.round(y[sample] ?? 0))
			.add(Math.round(corridor[sample] ?? 0))
			.add(Math.round((roughness[sample] ?? 0) * ROUGHNESS_PRECISION));
	});
}

/** The noise of a tile with nothing worked out yet. */
function emptyNoise(key: string): TileNoise {
	return {
		key,
		corridor: new Float64Array(TILE_CELLS * TILE_CELLS).fill(Number.NaN),
		value: new Float64Array(TILE_CELLS * TILE_CELLS),
	};
}

/**
 * One tile's values. `noise` is what was worked out for the tile before, if anything: cells
 * whose corridor is the very same take their noise from it, and what is worked out now is
 * written into it.
 */
function computeTile(
	tileI: number,
	tileJ: number,
	padded: Grid,
	mask: Uint8Array,
	window: Grid,
	localCorridor: (x: number, y: number) => { corridor: number; roughness: number },
	constants: FieldConstants,
	{ generator, frame }: OutlineOptions,
	noise: TileNoise,
	counts: { noised: number },
): Float64Array {
	const distance = signedDistance(window, cropGrid(padded, mask, window));
	const tileGrid: Grid = {
		cell: constants.cell,
		originI: tileI,
		originJ: tileJ,
		width: TILE_CELLS,
		height: TILE_CELLS,
	};
	const values = new Float64Array(TILE_CELLS * TILE_CELLS);
	for (let j = 0; j < TILE_CELLS; j++) {
		for (let i = 0; i < TILE_CELLS; i++) {
			const cell = j * TILE_CELLS + i;
			const d = distance[(j + constants.padCells) * window.width + i + constants.padCells] ?? 0;
			const clamped = Math.max(-constants.maxAmplitude, Math.min(constants.maxAmplitude, d));
			if (Math.abs(d) >= constants.maxAmplitude) {
				values[cell] = clamped;
				continue;
			}
			const x = cellX(tileGrid, i);
			const y = cellY(tileGrid, j);
			const { corridor, roughness } = localCorridor(x, y);
			const amplitude = corridor * generator.amplitudeOfCorridor * roughness;
			if (!(amplitude > 0 && Math.abs(d) < amplitude)) {
				values[cell] = clamped;
				continue;
			}
			let swing = noise.value[cell] ?? 0;
			if (noise.corridor[cell] !== corridor) {
				swing = coastNoise(
					x,
					y,
					corridor * generator.baseWavelengthOfCorridor,
					constants.ladder,
					generator,
					frame.seed,
				);
				noise.corridor[cell] = corridor;
				noise.value[cell] = swing;
				counts.noised += 1;
			}
			values[cell] = d + amplitude * swing;
		}
	}
	return values;
}

/** The sign each block of a tile's values shares: 1 all above zero, -1 none above, 0 mixed. */
function blockSigns(values: Float64Array): Int8Array {
	const signs = new Int8Array(TILE_BLOCKS * TILE_BLOCKS);
	for (let block = 0; block < signs.length; block++) {
		const firstJ = Math.floor(block / TILE_BLOCKS) * BLOCK_CELLS;
		const firstI = (block % TILE_BLOCKS) * BLOCK_CELLS;
		let above = 0;
		for (let j = firstJ; j < firstJ + BLOCK_CELLS; j++) {
			for (let i = firstI; i < firstI + BLOCK_CELLS; i++) {
				if ((values[j * TILE_CELLS + i] ?? 0) > 0) above++;
			}
		}
		signs[block] = above === BLOCK_CELLS * BLOCK_CELLS ? 1 : above === 0 ? -1 : 0;
	}
	return signs;
}

/** Natural coastline (world units) for painted land. Pass a cache to reuse unchanged tiles. */
export function naturalOutline(
	land: Paths64,
	ops: readonly OutlineOp[],
	options: OutlineOptions,
	cache: OutlineCache = new OutlineCache(),
): Paths64 {
	const { frame, metersPerMm, generator } = options;
	const painted = landBounds(land, frame.quantumM);
	const constants = fieldConstants(options);
	const region =
		painted && ops.length > 0 ? regionGrid(painted, options.extent, constants) : undefined;
	if (!region) {
		cache.tiles.clear();
		cache.last = undefined;
		return [];
	}

	// The mask reaches as far beyond the region as a tile reads beyond itself, in rows of whole
	// words, so every tile's window lies inside it and is told apart a word at a time.
	const padded: Grid = {
		cell: constants.cell,
		originI: region.originI - constants.padCells,
		originJ: region.originJ - constants.padCells,
		width: wholeWords(region.width + constants.padCells * 2),
		height: region.height + constants.padCells * 2,
	};
	const mask = rasterize(padded, pathsToRings(land, frame.quantumM));
	const words = [maskWords(mask)];
	const samples = new SampleIndex(
		boundarySamples(
			land,
			ops,
			frame,
			constants.blendRadius / SAMPLES_PER_BLEND_RADIUS,
			constants,
			generator,
		),
		constants.kernelRadius,
	);

	// One lattice serves every tile: its nodes belong to the world, not to a tile.
	const localCorridor = coarseLattice(constants.latticeSpacing, (x, y) =>
		samples.corridorAt(constants.kernelRadius, x, y),
	);
	const live = new Set<string>();
	const placed: { ti: number; tj: number; values: Float64Array; signs: Int8Array }[] = [];
	const outlineKey = new Fingerprint()
		.add(region.originI)
		.add(region.originJ)
		.add(region.width)
		.add(region.height);
	for (let tj = 0; tj < region.height; tj += TILE_CELLS) {
		for (let ti = 0; ti < region.width; ti += TILE_CELLS) {
			const tileI = region.originI + ti;
			const tileJ = region.originJ + tj;
			const window: Grid = {
				cell: constants.cell,
				originI: tileI - constants.padCells,
				originJ: tileJ - constants.padCells,
				width: TILE_CELLS + constants.padCells * 2,
				height: TILE_CELLS + constants.padCells * 2,
			};
			const key = `${tileI},${tileJ}`;
			live.add(key);
			const painted = windowDigest(padded, words, window);
			const print = new Fingerprint().addString(constants.key).add(painted.a).add(painted.b);
			addSamples(print, window, samples, constants);
			const fingerprint = print.digest();
			let entry = cache.tiles.get(key);
			if (entry?.fingerprint !== fingerprint) {
				const noise = entry?.noise?.key === constants.key ? entry.noise : emptyNoise(constants.key);
				const tile = computeTile(
					tileI,
					tileJ,
					padded,
					mask,
					window,
					localCorridor,
					constants,
					options,
					noise,
					cache,
				);
				entry = { fingerprint, values: tile, signs: blockSigns(tile), noise };
				cache.tiles.set(key, entry);
				cache.computed += 1;
			}
			outlineKey.addString(fingerprint);
			placed.push({ ti, tj, values: entry.values, signs: entry.signs });
		}
	}
	for (const key of cache.tiles.keys()) if (!live.has(key)) cache.tiles.delete(key);
	const key = outlineKey.digest();
	if (cache.last?.key === key) return cache.last.outline;

	// Only a changed field is put together and contoured.
	const values = new Float64Array(region.width * region.height);
	const uniform: UniformBlocks = {
		size: BLOCK_CELLS,
		across: region.width / BLOCK_CELLS,
		signs: new Int8Array((region.width / BLOCK_CELLS) * (region.height / BLOCK_CELLS)),
	};
	for (const tile of placed) {
		for (let j = 0; j < TILE_CELLS; j++) {
			values.set(
				tile.values.subarray(j * TILE_CELLS, (j + 1) * TILE_CELLS),
				(tile.tj + j) * region.width + tile.ti,
			);
		}
		for (let row = 0; row < TILE_BLOCKS; row++) {
			uniform.signs.set(
				tile.signs.subarray(row * TILE_BLOCKS, (row + 1) * TILE_BLOCKS),
				(tile.tj / BLOCK_CELLS + row) * uniform.across + tile.ti / BLOCK_CELLS,
			);
		}
	}

	// The region's outer ring is water, so every contour closes. A block of land on that ring
	// is all of one sign no longer.
	const water = (i: number, j: number) => {
		const k = j * region.width + i;
		values[k] = -Math.max(constants.cell, Math.abs(values[k] ?? 0));
		const block = Math.floor(j / BLOCK_CELLS) * uniform.across + Math.floor(i / BLOCK_CELLS);
		if (uniform.signs[block] === 1) uniform.signs[block] = 0;
	};
	for (let i = 0; i < region.width; i++) {
		water(i, 0);
		water(i, region.height - 1);
	}
	for (let j = 0; j < region.height; j++) {
		water(0, j);
		water(region.width - 1, j);
	}

	// Marching squares yields non-overlapping rings wound land-left (outer coasts positive,
	// lakes negative), which is already the form Clipper and the renderers expect.
	const result = contourRings(region, values, uniform).map((ring) =>
		ringToPath(chaikin(ring, generator.smoothingPasses), frame.quantumM, 0),
	);
	const unitsPerMm = metersPerMm / frame.quantumM;
	const unitsPerMm2 = unitsPerMm * unitsPerMm;
	const minIslet = generator.minIsletAreaMm2 * unitsPerMm2;
	const minLake = generator.minLakeAreaMm2 * unitsPerMm2;
	const outline = result.filter((path) => {
		const signed = area(path);
		return signed >= 0 ? signed >= minIslet : -signed >= minLake;
	});
	cache.last = { key, outline };
	return outline;
}
