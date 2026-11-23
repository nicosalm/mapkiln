import { describe, expect, it } from 'vitest';
import { pathsToRings, totalArea } from './geometry';
import { foldSurface } from './surface';
import { circle, FRAME, op } from './test-fixtures';

const RADIUS = 100_000;
const AREA_TOLERANCE = 0.01;
const BAND_INNER = 0.9;
const BAND_OUTER = 1.1;
const BAND_STEPS = 64;

/** A thick arc, like a brush stroke along part of a circle. */
function band(from: number, to: number): Float64Array {
	const points: number[] = [];
	for (let k = 0; k <= BAND_STEPS; k++) {
		const a = from + ((to - from) * k) / BAND_STEPS;
		points.push(Math.cos(a) * RADIUS * BAND_OUTER, Math.sin(a) * RADIUS * BAND_OUTER);
	}
	for (let k = BAND_STEPS; k >= 0; k--) {
		const a = from + ((to - from) * k) / BAND_STEPS;
		points.push(Math.cos(a) * RADIUS * BAND_INNER, Math.sin(a) * RADIUS * BAND_INNER);
	}
	return Float64Array.from(points);
}

function landArea(ops: Parameters<typeof foldSurface>[0]): number {
	return totalArea(pathsToRings(foldSurface(ops, FRAME), FRAME.quantumM));
}

describe('foldSurface', () => {
	it('paints land', () => {
		const area = landArea([op(circle(0, 0, RADIUS))]);
		expect(Math.abs(area / (Math.PI * RADIUS * RADIUS) - 1)).toBeLessThan(AREA_TOLERANCE);
	});

	it('merges overlapping land strokes', () => {
		const one = landArea([op(circle(0, 0, RADIUS))]);
		const two = landArea([op(circle(0, 0, RADIUS)), op(circle(RADIUS, 0, RADIUS))]);
		expect(two).toBeGreaterThan(one);
		expect(two).toBeLessThan(one * 2);
	});

	it('erases with water, in paint order', () => {
		const land = op(circle(0, 0, RADIUS));
		const lake = op(circle(0, 0, RADIUS / 2), 'water');
		const withLake = landArea([land, lake]);
		expect(withLake).toBeLessThan(landArea([land]));
		expect(landArea([lake, land])).toBeCloseTo(landArea([land]), -6);
	});

	it('records which op produced each vertex', () => {
		const a = op(circle(0, 0, RADIUS));
		const b = op(circle(RADIUS * 3, 0, RADIUS));
		const sources = new Set(foldSurface([a, b], FRAME).flatMap((path) => path.map((p) => p.z)));
		expect(sources).toEqual(new Set([1, 2]));
	});

	it('fills land enclosed by several strokes', () => {
		const overlap = 0.2;
		const left = op(band(0, Math.PI + overlap), 'land');
		const right = op(band(Math.PI, Math.PI * 2 + overlap), 'land');
		expect(landArea([left, right])).toBeGreaterThan(Math.PI * (RADIUS * BAND_OUTER) ** 2 * 0.98);
	});

	it('carves a lake into land that an outline enclosed earlier', () => {
		const overlap = 0.2;
		const left = op(band(0, Math.PI + overlap), 'land');
		const right = op(band(Math.PI, Math.PI * 2 + overlap), 'land');
		const filled = landArea([left, right]);
		const lake = op(circle(0, 0, RADIUS / 4), 'water');
		const lakeArea = Math.PI * (RADIUS / 4) ** 2;
		expect(landArea([left, right, lake])).toBeCloseTo(filled - lakeArea, -8);
	});

	it('keeps painted lakes inside enclosed land', () => {
		const land = op(circle(0, 0, RADIUS));
		const lake = op(circle(0, 0, RADIUS / 2), 'water');
		expect(landArea([land, lake])).toBeLessThan(landArea([land]) * 0.8);
	});
});
