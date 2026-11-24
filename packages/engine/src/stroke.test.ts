import { area, ClipType } from 'clipper2-ts';
import { describe, expect, it } from 'vitest';
import { ringToPath } from './geometry';
import { strokeShape } from './stroke';
import { apply } from './surface';
import { FRAME } from './test-fixtures';

const RADIUS_M = 200_000;
const BRUSH_M = 30_000;
const SAMPLES = 90;

/** A full loop drawn from angle 0, counter-clockwise or clockwise. */
function loop(direction: 1 | -1) {
	return Array.from({ length: SAMPLES + 1 }, (_, i) => {
		const angle = direction * (i / SAMPLES) * Math.PI * 2;
		return { x: Math.cos(angle) * RADIUS_M, y: Math.sin(angle) * RADIUS_M, pressure: 0.5 };
	});
}

/** Area in square meters that a stroke's rings paint together. */
function paintedArea(direction: 1 | -1): number {
	const shape = strokeShape(loop(direction), {
		diameterM: BRUSH_M,
		pressureSensitive: false,
		closeDistanceM: BRUSH_M,
	});
	expect(shape).toHaveLength(2);
	const painted = apply(
		ClipType.Union,
		shape.map((ring) => ringToPath(ring, FRAME.quantumM, 1)),
		[],
	);
	return painted.reduce((sum, path) => sum + area(path), 0) * FRAME.quantumM ** 2;
}

describe('a closed outline', () => {
	it('fills its whole inside whichever way round it is drawn', () => {
		// The loop and half the brush's width beyond it, with no gap along the band.
		const whole = Math.PI * (RADIUS_M + BRUSH_M / 2) ** 2;
		for (const direction of [1, -1] as const) {
			const painted = paintedArea(direction);
			expect(painted).toBeGreaterThan(whole * 0.97);
			expect(painted).toBeLessThan(whole * 1.03);
		}
	});
});
