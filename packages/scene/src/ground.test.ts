import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
	groundSource,
	pageBounds,
	SURFACE_MARGIN,
	SURFACE_SAMPLES,
	SURFACE_TILE_CELLS,
	type SurfaceTile,
	seenGroundY,
} from './ground';

const CELL_M = 2_000;
const LIFT_PER_M = 12;
const TILE_M = CELL_M * SURFACE_TILE_CELLS;
const PEAK_M = 3_000;
/** A dense reference walk checks this many points per cell. */
const REFERENCE_STEPS_PER_CELL = 64;

/** Tiles sampled from a height function, as the engine would build them. */
function tilesOf(height: (x: number, y: number) => number, indexes: [number, number][]) {
	return indexes.map(([ti, tj]): SurfaceTile => {
		const heights = new Float32Array(SURFACE_SAMPLES * SURFACE_SAMPLES);
		for (let b = 0; b < SURFACE_SAMPLES; b++) {
			for (let a = 0; a < SURFACE_SAMPLES; a++) {
				const x = (ti * SURFACE_TILE_CELLS - SURFACE_MARGIN + a + 0.5) * CELL_M;
				const y = (tj * SURFACE_TILE_CELLS - SURFACE_MARGIN + b + 0.5) * CELL_M;
				heights[b * SURFACE_SAMPLES + a] = height(x, y);
			}
		}
		return {
			ti,
			tj,
			cellM: CELL_M,
			heights,
			inland: new Float32Array(heights.length).fill(1),
			maxHeightM: Math.max(...heights),
		};
	});
}

/** A ridge running east to west across the middle of the first tile, with plains around it. */
const RIDGE_Y = TILE_M / 2;
const RIDGE_HALF_WIDTH_M = 20_000;
function ridge(_x: number, y: number): number {
	return PEAK_M * Math.max(0, 1 - Math.abs(y - RIDGE_Y) / RIDGE_HALF_WIDTH_M);
}

const BLOCK: [number, number][] = [
	[0, -1],
	[0, 0],
	[0, 1],
];
const ground = groundSource(tilesOf(ridge, BLOCK));
const X = TILE_M / 2;

describe('groundSource', () => {
	it('reads heights between samples, and open water where there is no tile', () => {
		expect(ground.heightAt(X, RIDGE_Y)).toBeGreaterThan(PEAK_M * 0.9);
		expect(ground.heightAt(X, RIDGE_Y + RIDGE_HALF_WIDTH_M * 2)).toBe(0);
		expect(ground.heightAt(TILE_M * 5.5, 0)).toBe(0);
		expect(ground.inlandAt(TILE_M * 5.5, 0)).toBe(Number.NEGATIVE_INFINITY);
		expect(ground.maxHeightM).toBeGreaterThan(PEAK_M * 0.9);
	});

	it('agrees across the seam between tiles', () => {
		const sloped = groundSource(
			tilesOf(
				(x, y) => x / 100 + y / 200 + 5_000,
				[
					[0, 0],
					[1, 0],
					[0, 1],
					[1, 1],
				],
			),
		);
		for (const offset of [-1.2, -0.6, -0.2, 0.2, 0.6, 1.2]) {
			const x = TILE_M + offset * CELL_M;
			const y = TILE_M + offset * CELL_M;
			expect(sloped.heightAt(x, y)).toBeCloseTo(x / 100 + y / 200 + 5_000, 3);
		}
	});
});

describe('the tilted view', () => {
	it('leaves flat ground where it lies', () => {
		const farSouth = RIDGE_Y + RIDGE_HALF_WIDTH_M * 3;
		expect(seenGroundY(ground, X, farSouth, LIFT_PER_M)).toBe(farSouth);
	});

	it('shows the near slope of a ridge where its far slope would be drawn', () => {
		const farSlope = RIDGE_Y - RIDGE_HALF_WIDTH_M / 2;
		const pageY = farSlope - ridge(X, farSlope) * LIFT_PER_M;
		expect(seenGroundY(ground, X, pageY, LIFT_PER_M)).toBeGreaterThan(RIDGE_Y);
	});

	it('finds the ground a page point shows: the point is drawn there, and nothing nearer is', () => {
		fc.assert(
			fc.property(
				fc.double({ min: CELL_M * 2, max: TILE_M - CELL_M * 2, noNaN: true }),
				fc.double({ min: -TILE_M / 2, max: TILE_M, noNaN: true }),
				(x, pageY) => {
					const seen = seenGroundY(ground, x, pageY, LIFT_PER_M);
					// The ground found is drawn at the page point...
					expect(seen - ground.heightAt(x, seen) * LIFT_PER_M).toBeCloseTo(pageY, 3);
					// ...and no ground nearer the viewer is drawn at or above it.
					const step = CELL_M / REFERENCE_STEPS_PER_CELL;
					const reach = ground.maxHeightM * LIFT_PER_M;
					let highestDrawn = Number.POSITIVE_INFINITY;
					for (let y = seen + step; y <= pageY + reach; y += step) {
						highestDrawn = Math.min(highestDrawn, y - ground.heightAt(x, y) * LIFT_PER_M);
					}
					expect(highestDrawn).toBeGreaterThan(pageY - 1e-6);
				},
			),
		);
	});
});

describe('pageBounds', () => {
	it('spans a tile from cell center to cell center, and north by its tallest lift', () => {
		expect(pageBounds({ ti: 1, tj: -2, cellM: CELL_M, maxHeightM: PEAK_M }, LIFT_PER_M)).toEqual({
			minX: TILE_M + CELL_M / 2,
			maxX: 2 * TILE_M + CELL_M / 2,
			minY: -2 * TILE_M + CELL_M / 2 - PEAK_M * LIFT_PER_M,
			maxY: -TILE_M + CELL_M / 2,
		});
	});

	it('holds every corner a backend draws, wherever its height lifts it', () => {
		const corner = fc.integer({ min: 0, max: SURFACE_TILE_CELLS });
		fc.assert(
			fc.property(
				fc.integer({ min: -50, max: 50 }),
				fc.integer({ min: -50, max: 50 }),
				fc.double({ min: 0, max: 20, noNaN: true }),
				fc.double({ min: 0, max: PEAK_M, noNaN: true }),
				fc.double({ min: 0, max: 1, noNaN: true }),
				corner,
				corner,
				(ti, tj, liftPerM, maxHeightM, share, column, row) => {
					const bounds = pageBounds({ ti, tj, cellM: CELL_M, maxHeightM }, liftPerM);
					const x = (ti * SURFACE_TILE_CELLS + column + 0.5) * CELL_M;
					const y = (tj * SURFACE_TILE_CELLS + row + 0.5) * CELL_M - share * maxHeightM * liftPerM;
					expect(x).toBeGreaterThanOrEqual(bounds.minX);
					expect(x).toBeLessThanOrEqual(bounds.maxX);
					expect(y).toBeGreaterThanOrEqual(bounds.minY);
					expect(y).toBeLessThanOrEqual(bounds.maxY);
				},
			),
		);
	});
});
