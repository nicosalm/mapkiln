// Natural outlines of painted areas, after mapgen4's coastlines: the zero contour of signed
// distance to the painted edge plus corridor-scaled noise in a band around it. Coasts use it,
// and so do the edges of mountain ranges, forests and other painted areas.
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
import { cellX, cellY, type Grid, rasterize, signedDistance } from './grid';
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

/** Tile values from previous runs, keyed by tile; reused when a tile's fingerprint matches. */
export class OutlineCache {
	tiles = new Map<string, { fingerprint: string; values: Float64Array; signs: Int8Array }>();
	/** The finished outline, kept while the region and every tile under it are unchanged. */
	last?: { key: string; outline: Paths64 };
	computed = 0;
}

interface BoundarySample {
	x: number;
	y: number;
	corridor: number;
	roughness: number;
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

function boundarySamples(
	land: Paths64,
	ops: readonly OutlineOp[],
	frame: WorldFrame,
	spacing: number,
	constants: FieldConstants,
	generator: SurfaceGenerator,
): BoundarySample[] {
	const samples: BoundarySample[] = [];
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
			for (let s = 0; s < steps; s++) {
				samples.push({ x: ax + (dx * s) / steps, y: ay + (dy * s) / steps, corridor, roughness });
			}
		}
	}
	return samples;
}

/** Edge samples bucketed on a grid, stored flat for fast neighborhood scans. */
class SampleIndex {
	private readonly buckets = new Map<number, BoundarySample[]>();

	constructor(
		samples: readonly BoundarySample[],
		private readonly size: number,
	) {
		for (const sample of samples) {
			const key = bucketKey(Math.floor(sample.x / size), Math.floor(sample.y / size));
			const bucket = this.buckets.get(key);
			if (bucket) bucket.push(sample);
			else this.buckets.set(key, [sample]);
		}
	}

	forEachWithin(bounds: Bounds, visit: (sample: BoundarySample) => void): void {
		const minBx = Math.floor(bounds.minX / this.size);
		const maxBx = Math.floor(bounds.maxX / this.size);
		const minBy = Math.floor(bounds.minY / this.size);
		const maxBy = Math.floor(bounds.maxY / this.size);
		for (let bx = minBx; bx <= maxBx; bx++) {
			for (let by = minBy; by <= maxBy; by++) {
				const bucket = this.buckets.get(bucketKey(bx, by));
				if (!bucket) continue;
				for (const sample of bucket) {
					if (
						sample.x >= bounds.minX &&
						sample.x <= bounds.maxX &&
						sample.y >= bounds.minY &&
						sample.y <= bounds.maxY
					) {
						visit(sample);
					}
				}
			}
		}
	}
}

/** Smooth per-point corridor and roughness: kernel-weighted average of nearby edge samples. */
function corridorAt(index: SampleIndex, radius: number, x: number, y: number) {
	const radiusSquared = radius * radius;
	let weightSum = 0;
	let corridor = 0;
	let roughness = 0;
	index.forEachWithin(
		{ minX: x - radius, minY: y - radius, maxX: x + radius, maxY: y + radius },
		(s) => {
			const r2 = (s.x - x) ** 2 + (s.y - y) ** 2;
			if (r2 >= radiusSquared) return;
			const falloff = 1 - r2 / radiusSquared;
			const w = falloff * falloff;
			weightSum += w;
			corridor += w * s.corridor;
			roughness += w * s.roughness;
		},
	);
	return weightSum === 0
		? { corridor: 0, roughness: 0 }
		: { corridor: corridor / weightSum, roughness: roughness / weightSum };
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

function tileFingerprint(
	region: Grid,
	mask: Uint8Array,
	window: Grid,
	samples: SampleIndex,
	constants: FieldConstants,
): string {
	const fingerprint = new Fingerprint().addString(constants.key);
	for (let j = 0; j < window.height; j++) {
		const rj = window.originJ + j - region.originJ;
		for (let i = 0; i < window.width; i++) {
			const ri = window.originI + i - region.originI;
			const inside = ri >= 0 && rj >= 0 && ri < region.width && rj < region.height;
			fingerprint.add(inside ? (mask[rj * region.width + ri] ?? 0) : 0);
		}
	}
	const tileMinI = window.originI + constants.padCells;
	const tileMinJ = window.originJ + constants.padCells;
	const reach = {
		minX: tileMinI * constants.cell - constants.sampleReach,
		minY: tileMinJ * constants.cell - constants.sampleReach,
		maxX: (tileMinI + TILE_CELLS) * constants.cell + constants.sampleReach,
		maxY: (tileMinJ + TILE_CELLS) * constants.cell + constants.sampleReach,
	};
	samples.forEachWithin(reach, (s) => {
		fingerprint
			.add(Math.round(s.x))
			.add(Math.round(s.y))
			.add(Math.round(s.corridor))
			.add(Math.round(s.roughness * ROUGHNESS_PRECISION));
	});
	return fingerprint.digest();
}

function computeTile(
	tileI: number,
	tileJ: number,
	region: Grid,
	mask: Uint8Array,
	window: Grid,
	samples: SampleIndex,
	constants: FieldConstants,
	{ generator, frame }: OutlineOptions,
): Float64Array {
	const windowMask = new Uint8Array(window.width * window.height);
	for (let j = 0; j < window.height; j++) {
		const rj = window.originJ + j - region.originJ;
		for (let i = 0; i < window.width; i++) {
			const ri = window.originI + i - region.originI;
			if (ri >= 0 && rj >= 0 && ri < region.width && rj < region.height) {
				windowMask[j * window.width + i] = mask[rj * region.width + ri] ?? 0;
			}
		}
	}
	const distance = signedDistance(window, windowMask);
	const localCorridor = coarseLattice(constants.latticeSpacing, (x, y) =>
		corridorAt(samples, constants.kernelRadius, x, y),
	);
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
			const d = distance[(j + constants.padCells) * window.width + i + constants.padCells] ?? 0;
			const clamped = Math.max(-constants.maxAmplitude, Math.min(constants.maxAmplitude, d));
			if (Math.abs(d) >= constants.maxAmplitude) {
				values[j * TILE_CELLS + i] = clamped;
				continue;
			}
			const x = cellX(tileGrid, i);
			const y = cellY(tileGrid, j);
			const { corridor, roughness } = localCorridor(x, y);
			const amplitude = corridor * generator.amplitudeOfCorridor * roughness;
			values[j * TILE_CELLS + i] =
				amplitude > 0 && Math.abs(d) < amplitude
					? d +
						amplitude *
							coastNoise(
								x,
								y,
								corridor * generator.baseWavelengthOfCorridor,
								constants.ladder,
								generator,
								frame.seed,
							)
					: clamped;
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

	const mask = rasterize(region, pathsToRings(land, frame.quantumM));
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
			const fingerprint = tileFingerprint(region, mask, window, samples, constants);
			let entry = cache.tiles.get(key);
			if (entry?.fingerprint !== fingerprint) {
				const tile = computeTile(tileI, tileJ, region, mask, window, samples, constants, options);
				entry = { fingerprint, values: tile, signs: blockSigns(tile) };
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
