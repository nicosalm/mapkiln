import { strokeShape } from '@map/engine';
import { describe, expect, it } from 'vitest';
import { brushSizing } from './brush';
import { CLOSE_OUTLINE_MIN_PX, HOME_MAGNIFICATION, MOUSE_PRESSURE, WORLD } from './config';
import { centeredView, pixelsPerMeter } from './view';

const VIEWPORT = { widthPx: 1400, heightPx: 900 };
const PPM = pixelsPerMeter(centeredView(WORLD, HOME_MAGNIFICATION), WORLD, VIEWPORT);
const RADIUS_PX = 120;
const ARC_SAMPLES = 80;

/** A circle drawn from angle 0, leaving a gap of `gapPx` between its end and its start. */
function arc(gapPx: number) {
	const sweep = Math.PI * 2 - gapPx / RADIUS_PX;
	return Array.from({ length: ARC_SAMPLES + 1 }, (_, i) => {
		const angle = (i / ARC_SAMPLES) * sweep;
		return {
			x: (Math.cos(angle) * RADIUS_PX) / PPM,
			y: (Math.sin(angle) * RADIUS_PX) / PPM,
			pressure: MOUSE_PRESSURE,
		};
	});
}

function ringsPainted(chosenPx: number, gapPx: number): number {
	const { paintPx, closePx } = brushSizing(chosenPx, PPM);
	return strokeShape(arc(gapPx), {
		diameterM: paintPx / PPM,
		pressureSensitive: false,
		closeDistanceM: closePx / PPM,
	}).length;
}

const OUTLINE_ONLY = 1;
const OUTLINE_AND_INSIDE = 2;

describe('closing an outline', () => {
	it('fills a loop whose end comes back to within about a brush width of its start', () => {
		for (const chosenPx of [24, 40, 80]) {
			const { paintPx } = brushSizing(chosenPx, PPM);
			expect(ringsPainted(chosenPx, paintPx)).toBe(OUTLINE_AND_INSIDE);
		}
	});

	it('leaves an open curve open: a gap of several brush widths is not a closed outline', () => {
		for (const chosenPx of [24, 40, 80]) {
			const { paintPx } = brushSizing(chosenPx, PPM);
			expect(ringsPainted(chosenPx, paintPx * 3)).toBe(OUTLINE_ONLY);
		}
	});

	it('still closes a fine brush within a distance a hand can aim', () => {
		const { paintPx, closePx } = brushSizing(1, PPM);
		expect(closePx).toBeGreaterThanOrEqual(CLOSE_OUTLINE_MIN_PX);
		expect(ringsPainted(1, Math.max(CLOSE_OUTLINE_MIN_PX, paintPx) * 0.9)).toBe(OUTLINE_AND_INSIDE);
	});
});
