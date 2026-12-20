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

/** Whether the stroke paints the middle of the circle it was drawn round. */
function fillsInside(chosenPx: number, gapPx: number): boolean {
	const { paintPx, closePx } = brushSizing(chosenPx, PPM);
	const rings = strokeShape(arc(gapPx), {
		diameterM: paintPx / PPM,
		pressureSensitive: false,
		closeDistanceM: closePx / PPM,
	});
	return rings.some((ring) => {
		let crossings = 0;
		const n = ring.length / 2;
		for (let i = 0, j = n - 1; i < n; j = i++) {
			const [xi, yi, xj, yj] = [
				ring[i * 2] ?? 0,
				ring[i * 2 + 1] ?? 0,
				ring[j * 2] ?? 0,
				ring[j * 2 + 1] ?? 0,
			];
			if (yi > 0 !== yj > 0 && xi + ((0 - yi) * (xj - xi)) / (yj - yi) > 0) crossings += 1;
		}
		return crossings % 2 === 1;
	});
}

describe('closing an outline', () => {
	it('fills a loop whose end comes back to within about a brush width of its start', () => {
		for (const chosenPx of [24, 40, 80]) {
			const { paintPx } = brushSizing(chosenPx, PPM);
			expect(fillsInside(chosenPx, paintPx)).toBe(true);
		}
	});

	it('leaves an open curve open: a gap of several brush widths is not a closed outline', () => {
		for (const chosenPx of [24, 40, 80]) {
			const { paintPx } = brushSizing(chosenPx, PPM);
			expect(fillsInside(chosenPx, paintPx * 3)).toBe(false);
		}
	});

	it('still closes a fine brush within a distance a hand can aim', () => {
		const { paintPx, closePx } = brushSizing(1, PPM);
		expect(closePx).toBeGreaterThanOrEqual(CLOSE_OUTLINE_MIN_PX);
		expect(fillsInside(1, Math.max(CLOSE_OUTLINE_MIN_PX, paintPx) * 0.9)).toBe(true);
	});
});
