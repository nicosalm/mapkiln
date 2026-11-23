// Coastline as the sea-level contour of a field (after mapgen4): signed distance to the
// painted edge, plus corridor-scaled noise in a band around it. Outside the band the noise
// cannot flip the sign, so it is skipped.
import type { SurfaceGenerator } from '@map/packs';
import type { Bounds, Ring } from '@map/scene';
import { area, Clipper64, ClipType, FillRule, type Paths64 } from 'clipper2-ts';
import { coastNoise, octaveLadder } from './coast-noise';
import { contourRings } from './contour';
import { pathsToRings, ringToPath, type WorldFrame } from './geometry';
import { cellX, cellY, gridCovering, rasterize, signedDistance } from './grid';
import { opForSource, type SurfaceOp } from './surface';

const CHAIKIN_NEAR = 0.25;
const CHAIKIN_FAR = 0.75;
const BUCKET_KEY_STRIDE = 2 ** 21;
const BUCKET_KEY_OFFSET = 2 ** 20;
const SAMPLES_PER_BLEND_RADIUS = 4;
/** Corridor blending is smooth over the blend radius, so a coarse lattice plus bilinear lookup suffices. */
const LATTICE_PER_BLEND_RADIUS = 2;
const LATTICE_DIAGONAL = Math.SQRT2;

export interface CoastOptions {
	frame: WorldFrame;
	metersPerMm: number;
	generator: SurfaceGenerator;
	/** Area the map shows; land beyond it (plus the noise band) is cut at its edge. */
	extent: Bounds;
}

interface BoundarySample {
	x: number;
	y: number;
	corridor: number;
	roughness: number;
}

function bucketKey(bx: number, by: number): number {
	return (bx + BUCKET_KEY_OFFSET) * BUCKET_KEY_STRIDE + (by + BUCKET_KEY_OFFSET);
}

function boundarySamples(
	land: Paths64,
	ops: readonly SurfaceOp[],
	frame: WorldFrame,
	spacing: number,
) {
	const samples: BoundarySample[] = [];
	for (const path of land) {
		for (let i = 0; i < path.length; i++) {
			const a = path[i];
			const b = path[(i + 1) % path.length];
			if (!a || !b) continue;
			const op = opForSource(ops, a.z) ?? ops[0];
			const ax = a.x * frame.quantumM;
			const ay = a.y * frame.quantumM;
			const dx = b.x * frame.quantumM - ax;
			const dy = b.y * frame.quantumM - ay;
			const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / spacing));
			for (let s = 0; s < steps; s++) {
				samples.push({
					x: ax + (dx * s) / steps,
					y: ay + (dy * s) / steps,
					corridor: op?.corridorM ?? 0,
					roughness: op?.roughness ?? 0,
				});
			}
		}
	}
	return samples;
}

/** Smooth per-point corridor and roughness: kernel-weighted average of nearby edge samples. */
function corridorField(samples: readonly BoundarySample[], radius: number) {
	const buckets = new Map<number, BoundarySample[]>();
	for (const sample of samples) {
		const key = bucketKey(Math.floor(sample.x / radius), Math.floor(sample.y / radius));
		const bucket = buckets.get(key);
		if (bucket) bucket.push(sample);
		else buckets.set(key, [sample]);
	}
	const radiusSquared = radius * radius;
	return (x: number, y: number): { corridor: number; roughness: number } => {
		const bx = Math.floor(x / radius);
		const by = Math.floor(y / radius);
		let weightSum = 0;
		let corridor = 0;
		let roughness = 0;
		for (let ox = -1; ox <= 1; ox++) {
			for (let oy = -1; oy <= 1; oy++) {
				for (const s of buckets.get(bucketKey(bx + ox, by + oy)) ?? []) {
					const r2 = (s.x - x) ** 2 + (s.y - y) ** 2;
					if (r2 >= radiusSquared) continue;
					const falloff = 1 - r2 / radiusSquared;
					const w = falloff * falloff;
					weightSum += w;
					corridor += w * s.corridor;
					roughness += w * s.roughness;
				}
			}
		}
		return weightSum === 0
			? { corridor: 0, roughness: 0 }
			: { corridor: corridor / weightSum, roughness: roughness / weightSum };
	};
}

/** Samples `field` on a coarse lattice over `region`; returns a bilinear lookup. */
function coarseLattice(
	region: Bounds,
	spacing: number,
	field: (x: number, y: number) => { corridor: number; roughness: number },
) {
	// Anchored to world multiples of `spacing`, so results don't depend on the region's extent.
	const originX = Math.floor(region.minX / spacing) * spacing;
	const originY = Math.floor(region.minY / spacing) * spacing;
	const columns = Math.ceil((region.maxX - originX) / spacing) + 2;
	const rows = Math.ceil((region.maxY - originY) / spacing) + 2;
	const corridor = new Float64Array(columns * rows);
	const roughness = new Float64Array(columns * rows);
	for (let r = 0; r < rows; r++) {
		for (let c = 0; c < columns; c++) {
			const value = field(originX + c * spacing, originY + r * spacing);
			corridor[r * columns + c] = value.corridor;
			roughness[r * columns + c] = value.roughness;
		}
	}
	const bilinear = (values: Float64Array, c: number, r: number, fc: number, fr: number) => {
		const a = values[r * columns + c] ?? 0;
		const b = values[r * columns + c + 1] ?? 0;
		const d = values[(r + 1) * columns + c] ?? 0;
		const e = values[(r + 1) * columns + c + 1] ?? 0;
		return (a + (b - a) * fc) * (1 - fr) + (d + (e - d) * fc) * fr;
	};
	return (x: number, y: number) => {
		const gx = (x - originX) / spacing;
		const gy = (y - originY) / spacing;
		const c = Math.min(columns - 2, Math.max(0, Math.floor(gx)));
		const r = Math.min(rows - 2, Math.max(0, Math.floor(gy)));
		const fc = gx - c;
		const fr = gy - r;
		return {
			corridor: bilinear(corridor, c, r, fc, fr),
			roughness: bilinear(roughness, c, r, fc, fr),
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

function intersect(a: Bounds, b: Bounds): Bounds {
	return {
		minX: Math.max(a.minX, b.minX),
		minY: Math.max(a.minY, b.minY),
		maxX: Math.min(a.maxX, b.maxX),
		maxY: Math.min(a.maxY, b.maxY),
	};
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

/** Natural coastline (world units) for painted land. */
export function coastline(
	land: Paths64,
	ops: readonly SurfaceOp[],
	options: CoastOptions,
): Paths64 {
	const { frame, metersPerMm, generator } = options;
	const painted = landBounds(land, frame.quantumM);
	if (!painted || ops.length === 0) return [];

	let maxAmplitude = 0;
	let maxCorridor = 0;
	for (const op of ops) {
		maxCorridor = Math.max(maxCorridor, op.corridorM);
		maxAmplitude = Math.max(
			maxAmplitude,
			op.corridorM * generator.amplitudeOfCorridor * op.roughness,
		);
	}
	const cell = generator.finestWavelengthMm * metersPerMm * generator.gridOfFinest;
	const margin = maxAmplitude + cell * 2;
	const region = intersect(
		{
			minX: painted.minX - margin,
			minY: painted.minY - margin,
			maxX: painted.maxX + margin,
			maxY: painted.maxY + margin,
		},
		{
			minX: options.extent.minX - margin,
			minY: options.extent.minY - margin,
			maxX: options.extent.maxX + margin,
			maxY: options.extent.maxY + margin,
		},
	);
	if (region.minX >= region.maxX || region.minY >= region.maxY) return [];

	const grid = gridCovering(region, cell, 0);
	const rings = pathsToRings(land, frame.quantumM);
	const distance = signedDistance(grid, rasterize(grid, rings));

	const blendRadius = Math.max(maxCorridor * generator.blendOfCorridor, cell * 2);
	// Every lattice node a band cell interpolates from must see some edge samples.
	const latticeSpacing = blendRadius / LATTICE_PER_BLEND_RADIUS;
	const kernelRadius = blendRadius + maxAmplitude + latticeSpacing * LATTICE_DIAGONAL;
	const localCorridor = coarseLattice(
		region,
		latticeSpacing,
		corridorField(
			boundarySamples(land, ops, frame, blendRadius / SAMPLES_PER_BLEND_RADIUS),
			kernelRadius,
		),
	);
	const ladder = octaveLadder(
		generator,
		generator.finestWavelengthMm * metersPerMm,
		maxCorridor * generator.baseWavelengthOfCorridor,
	);

	const values = new Float64Array(distance.length);
	for (let j = 0; j < grid.height; j++) {
		for (let i = 0; i < grid.width; i++) {
			const k = j * grid.width + i;
			const d = distance[k] ?? 0;
			const border = i === 0 || j === 0 || i === grid.width - 1 || j === grid.height - 1;
			if (border) {
				values[k] = -Math.max(cell, Math.abs(d));
				continue;
			}
			if (Math.abs(d) >= maxAmplitude) {
				values[k] = d;
				continue;
			}
			const x = cellX(grid, i);
			const y = cellY(grid, j);
			const { corridor, roughness } = localCorridor(x, y);
			const amplitude = corridor * generator.amplitudeOfCorridor * roughness;
			values[k] =
				amplitude > 0
					? d +
						amplitude *
							coastNoise(
								x,
								y,
								corridor * generator.baseWavelengthOfCorridor,
								ladder,
								generator,
								frame.seed,
							)
					: d;
		}
	}

	const contours = contourRings(grid, values).map((ring) =>
		ringToPath(chaikin(ring, generator.smoothingPasses), frame.quantumM, 0),
	);
	const clipper = new Clipper64();
	clipper.addSubject(contours);
	const result: Paths64 = [];
	clipper.execute(ClipType.Union, FillRule.NonZero, result);
	const unitsPerMm = metersPerMm / frame.quantumM;
	const minArea = generator.minFeatureAreaMm2 * unitsPerMm * unitsPerMm;
	return result.filter((path) => Math.abs(area(path)) >= minArea);
}
