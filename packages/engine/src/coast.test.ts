import { surfaceGenerator } from '@map/packs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { coastline } from './coast';
import { octaveLadder } from './coast-noise';
import { pathsToRings, totalArea } from './geometry';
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
	return coastline(foldSurface(ops, FRAME), ops, options);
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

describe('coastline', () => {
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

	it('drops specks smaller than the minimum feature size', () => {
		const unitsPerMm = METERS_PER_MM / FRAME.quantumM;
		const minArea = surfaceGenerator.minFeatureAreaMm2 * unitsPerMm * unitsPerMm;
		const ops = [op(circle(0, 0, RADIUS)), op(circle(RADIUS * 3, 0, RADIUS / 2))];
		for (const path of coast(ops)) {
			let twice = 0;
			for (let i = 0; i < path.length; i++) {
				const a = path[i];
				const b = path[(i + 1) % path.length];
				if (a && b) twice += a.x * b.y - b.x * a.y;
			}
			expect(Math.abs(twice / 2)).toBeGreaterThanOrEqual(minArea);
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
