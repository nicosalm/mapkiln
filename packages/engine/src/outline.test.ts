import { surfaceGenerator } from '@map/packs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { pathsToRings, totalArea } from './geometry';
import { naturalOutline, OutlineCache } from './outline';
import { octaveLadder } from './outline-noise';
import { foldSurface, type SurfaceOp } from './surface';
import { circle, FRAME, METERS_PER_MM, op } from './test-fixtures';

const RADIUS = 150_000;
const FAR_AWAY = 2_500_000;
const EXTENT = { minX: -4e6, minY: -4e6, maxX: 4e6, maxY: 4e6 };
const AREA_DRIFT_LIMIT = 0.35;
const SMOOTH_AREA_DRIFT_LIMIT = 0.03;
const options = {
	frame: FRAME,
	metersPerMm: METERS_PER_MM,
	generator: surfaceGenerator,
	extent: EXTENT,
};

function coast(ops: SurfaceOp[]) {
	return naturalOutline(foldSurface(ops, FRAME), ops, options);
}

function area(paths: ReturnType<typeof coast>): number {
	return totalArea(pathsToRings(paths, FRAME.quantumM));
}

function pointsNear(paths: ReturnType<typeof coast>, cx: number, limit: number): string[] {
	return paths
		.flat()
		.filter((p) => Math.abs(p.x * FRAME.quantumM - cx) < limit)
		.map((p) => `${p.x},${p.y}`)
		.sort();
}

describe('naturalOutline', () => {
	it('is deterministic', () => {
		const island = [op(circle(0, 0, RADIUS))];
		expect(coast(island)).toEqual(coast(island));
	});

	it('roughens the outline but keeps roughly the same land', () => {
		const island = [op(circle(0, 0, RADIUS))];
		const before = Math.PI * RADIUS * RADIUS;
		const after = area(coast(island));
		expect(Math.abs(after / before - 1)).toBeLessThan(AREA_DRIFT_LIMIT);
		expect(coast(island).flat().length).toBeGreaterThan(100);
	});

	it('follows zero-roughness strokes closely', () => {
		const island = [op(circle(0, 0, RADIUS), 'land', { roughness: 0 })];
		const before = Math.PI * RADIUS * RADIUS;
		expect(Math.abs(area(coast(island)) / before - 1)).toBeLessThan(SMOOTH_AREA_DRIFT_LIMIT);
	});

	it('produces outer coasts with positive winding and lakes with negative winding', () => {
		const ops = [
			op(circle(0, 0, RADIUS * 2), 'land', { roughness: 0 }),
			op(circle(0, 0, RADIUS), 'water', { roughness: 0 }),
		];
		const rings = pathsToRings(coast(ops), FRAME.quantumM);
		const areas = rings.map((ring) => totalArea([ring])).sort((a, b) => a - b);
		expect(areas[0]).toBeLessThan(0);
		expect(areas.at(-1)).toBeGreaterThan(0);
	});

	it('drops islets and lakes smaller than their minimum sizes', () => {
		const unitsPerMm = METERS_PER_MM / FRAME.quantumM;
		const minIslet = surfaceGenerator.minIsletAreaMm2 * unitsPerMm * unitsPerMm;
		const minLake = surfaceGenerator.minLakeAreaMm2 * unitsPerMm * unitsPerMm;
		const ops = [op(circle(0, 0, RADIUS)), op(circle(RADIUS * 3, 0, RADIUS / 2))];
		for (const path of coast(ops)) {
			let twice = 0;
			for (let i = 0; i < path.length; i++) {
				const a = path[i];
				const b = path[(i + 1) % path.length];
				if (a && b) twice += a.x * b.y - b.x * a.y;
			}
			const signed = twice / 2;
			if (signed >= 0) expect(signed).toBeGreaterThanOrEqual(minIslet);
			else expect(-signed).toBeGreaterThanOrEqual(minLake);
		}
	});

	it('is local: a distant island does not change this one', () => {
		fc.assert(
			fc.property(fc.integer({ min: -FAR_AWAY / 2, max: FAR_AWAY / 2 }), (dy) => {
				const island = op(circle(0, 0, RADIUS));
				const distant = op(circle(FAR_AWAY, dy, RADIUS));
				const alone = pointsNear(coast([island]), 0, FAR_AWAY / 2);
				const together = pointsNear(coast([island, distant]), 0, FAR_AWAY / 2);
				expect(together).toEqual(alone);
			}),
			{ numRuns: 3 },
		);
	});
});

describe('octaveLadder', () => {
	it('only adds finer octaves on finer-scale maps', () => {
		const coarsest = 120_000;
		const continental = octaveLadder(surfaceGenerator, 3_500, coarsest);
		const regional = octaveLadder(surfaceGenerator, 350, coarsest);
		expect(regional.slice(regional.length - continental.length)).toEqual(continental);
		expect(regional.length).toBeGreaterThan(continental.length);
	});
});

describe('tiled coast cache', () => {
	const WIDE_EXTENT = { minX: -8e6, minY: -4e6, maxX: 8e6, maxY: 4e6 };
	const wide = { ...options, extent: WIDE_EXTENT };
	const spread = (count: number) =>
		Array.from({ length: count }, (_, i) =>
			op(
				circle((i % 5) * 1_200_000 - 2_400_000, Math.floor(i / 5) * 1_200_000 - 1_200_000, RADIUS),
			),
		);

	it('gives exactly the same coast as a fresh computation', () => {
		fc.assert(
			fc.property(
				fc.array(fc.integer({ min: 1, max: 15 }), { minLength: 2, maxLength: 5 }),
				(lengths) => {
					const ops = spread(15);
					const cache = new OutlineCache();
					for (const length of lengths) {
						const prefix = ops.slice(0, length);
						const land = foldSurface(prefix, FRAME);
						expect(naturalOutline(land, prefix, wide, cache)).toEqual(
							naturalOutline(land, prefix, wide),
						);
					}
				},
			),
			{ numRuns: 4 },
		);
	});

	// A tile was worked out whole whenever anything in reach of it changed, noise and all, though
	// the noise at a cell changes only where a stroke near it changes its corridor.
	it('works the noise out again only near an edit, in a tile it computes again, and gives what a fresh run gives', () => {
		// Two islands in one tile of the coast's field, too far apart to share a corridor.
		const west = op(circle(200_000, 500_000, RADIUS / 2));
		const east = op(circle(800_000, 500_000, RADIUS / 2));
		const cache = new OutlineCache();
		naturalOutline(foldSurface([west, east], FRAME), [west, east], wide, cache);
		const first = cache.noised;
		const computed = cache.computed;
		expect(first).toBeGreaterThan(0);
		const nudged = [west, east, op(circle(800_000 + RADIUS / 2, 500_000, RADIUS / 6))];
		const land = foldSurface(nudged, FRAME);
		const coastline = naturalOutline(land, nudged, wide, cache);
		expect(cache.computed).toBeGreaterThan(computed);
		const again = cache.noised - first;
		expect(again).toBeGreaterThan(0);
		// The western island's noise is as it was: well under the whole tile's is worked out.
		expect(again).toBeLessThan(first * 0.8);
		expect(coastline).toEqual(naturalOutline(land, nudged, wide));
	});

	it('recomputes only tiles near a local edit', () => {
		const ops = spread(15);
		const cache = new OutlineCache();
		naturalOutline(foldSurface(ops, FRAME), ops, wide, cache);
		const total = cache.tiles.size;
		const computedBefore = cache.computed;
		const nudged = [...ops, op(circle(-2_400_000 + RADIUS, -1_200_000, RADIUS / 3))];
		naturalOutline(foldSurface(nudged, FRAME), nudged, wide, cache);
		const recomputed = cache.computed - computedBefore;
		expect(recomputed).toBeGreaterThan(0);
		expect(recomputed).toBeLessThan(total / 2);
	});
});
