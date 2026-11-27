import { describe, expect, it } from 'vitest';
import { pathsToRings, totalArea } from './geometry';
import { FoldCache, foldSurface } from './surface';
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

describe('FoldCache', () => {
	const islands = (count: number) =>
		Array.from({ length: count }, (_, i) =>
			op(circle(i * RADIUS * 1.5, (i % 3) * RADIUS, RADIUS), i % 4 === 3 ? 'water' : 'land'),
		);

	it('matches a fresh fold through appends, undos and redos', () => {
		const ops = islands(70);
		const cache = new FoldCache();
		const sequence = [10, 40, 39, 70, 33, 70, 69, 5, 70];
		for (const length of sequence) {
			const prefix = ops.slice(0, length);
			expect(cache.fold(prefix, FRAME).land).toEqual(foldSurface(prefix, FRAME));
		}
	});

	it('replays only new ops when strokes are appended', () => {
		const ops = islands(40);
		const cache = new FoldCache();
		cache.fold(ops.slice(0, 39), FRAME);
		const before = cache.replayed;
		cache.fold(ops, FRAME);
		expect(cache.replayed - before).toBe(1);
	});

	it('replays from the nearest checkpoint on undo', () => {
		const ops = islands(70);
		const cache = new FoldCache();
		cache.fold(ops, FRAME);
		const before = cache.replayed;
		cache.fold(ops.slice(0, 69), FRAME);
		expect(cache.replayed - before).toBeLessThanOrEqual(32);
	});

	// Regression: every fold left its state behind, so painting stroke by stroke kept a copy
	// of the whole layer per stroke and the engine's memory grew with every one.
	it('keeps a state per checkpoint and the latest, not one per stroke', () => {
		const ops = islands(70);
		const cache = new FoldCache();
		for (let length = 1; length <= ops.length; length++) cache.fold(ops.slice(0, length), FRAME);
		expect(cache.checkpointFor(ops, FRAME)).toBeDefined();
		expect(cache.checkpointFor(ops.slice(0, 64), FRAME)).toBeDefined();
		for (const length of [1, 31, 50, 69]) {
			expect(cache.checkpointFor(ops.slice(0, length), FRAME)).toBeUndefined();
		}
	});

	it('holds one fold beside the latest when asked to: a look ahead and back replays nothing', () => {
		const ops = islands(46);
		const cache = new FoldCache();
		const painted = ops.slice(0, 40);
		const land = cache.fold(painted, FRAME);
		// Strokes that may never be painted are folded on top, one more each time.
		cache.hold(painted.length);
		cache.fold(ops.slice(0, 41), FRAME);
		cache.hold(painted.length);
		cache.fold(ops.slice(0, 42), FRAME);
		const before = cache.replayed;
		expect(cache.fold(painted, FRAME)).toBe(land);
		expect(cache.fold(ops.slice(0, 42), FRAME).land).toEqual(foldSurface(ops.slice(0, 42), FRAME));
		expect(cache.replayed - before).toBe(2);
		// One fold is held, not each that ever was: holding another lets the first go.
		cache.hold(42);
		cache.fold(ops.slice(0, 45), FRAME);
		expect(cache.checkpointFor(ops.slice(0, 42), FRAME)).toBeDefined();
		expect(cache.checkpointFor(painted, FRAME)).toBeUndefined();
	});
});
