import { describe, expect, it } from 'vitest';
import { pathsToRings, totalArea } from './geometry';
import { isClosedOutline, type StrokeSample, strokeOutline, strokeShape } from './stroke';
import { foldSurface } from './surface';
import { FRAME, op } from './test-fixtures';

const RADIUS = 200_000;
const SAMPLES = 120;
const options = { diameterM: 20_000, pressureSensitive: false, closeDistanceM: 30_000 };

function arc(sweep: number): StrokeSample[] {
	return Array.from({ length: SAMPLES + 1 }, (_, i) => {
		const angle = (i / SAMPLES) * sweep;
		return { x: Math.cos(angle) * RADIUS, y: Math.sin(angle) * RADIUS, pressure: 0.5 };
	});
}

describe('stroke shapes', () => {
	it('fills a loop drawn back to its start', () => {
		const loop = arc(Math.PI * 2);
		expect(isClosedOutline(loop, options)).toBe(true);
		const shape = strokeShape(loop, options);
		const land = totalArea(
			pathsToRings(foldSurface([{ ...op(new Float64Array()), shape }], FRAME), FRAME.quantumM),
		);
		expect(land).toBeGreaterThan(Math.PI * RADIUS * RADIUS * 0.95);
	});

	it('leaves an open stroke as a brush mark', () => {
		const open = arc(Math.PI);
		expect(isClosedOutline(open, options)).toBe(false);
		expect(strokeShape(open, options)).toHaveLength(1);
	});

	it('does not fill a tiny scribble', () => {
		const dab = arc(Math.PI * 2).map((s) => ({ ...s, x: s.x / 100, y: s.y / 100 }));
		expect(isClosedOutline(dab, options)).toBe(false);
	});

	it('ignores a pointer held still: no spikes from repeated samples', () => {
		const path = arc(Math.PI / 2);
		const middle = path[SAMPLES / 4] ?? { x: 0, y: 0, pressure: 0.5 };
		const dwelling = [
			...path.slice(0, SAMPLES / 4),
			...Array.from({ length: 200 }, () => ({ ...middle })),
			...path.slice(SAMPLES / 4),
		];
		const reach = (ring: Float64Array) => {
			let max = 0;
			for (let i = 0; i < ring.length; i += 2)
				max = Math.max(max, Math.hypot(ring[i] ?? 0, ring[i + 1] ?? 0));
			return max;
		};
		const spikeLimit = RADIUS + options.diameterM;
		expect(reach(strokeOutline(dwelling, options))).toBeLessThan(spikeLimit);
		expect(strokeOutline(dwelling, options)).toEqual(strokeOutline(path, options));
	});
});
