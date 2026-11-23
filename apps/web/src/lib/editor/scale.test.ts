import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatDistance, gridLevels, scaleBar } from './scale';

const FADE_START_PX = 10;
const FULL_PX = 40;
const ROUND = /^(1|5)0*$/;
const ppm = fc.double({ min: 1e-6, max: 1, noNaN: true });

describe('gridLevels', () => {
	it('returns round, nested levels from faint to the first full-strength one', () => {
		fc.assert(
			fc.property(ppm, (pixelsPerMeter) => {
				const levels = gridLevels(pixelsPerMeter, FADE_START_PX, FULL_PX);
				for (const [index, level] of levels.entries()) {
					expect(String(level.meters)).toMatch(ROUND);
					expect(level.meters * pixelsPerMeter).toBeGreaterThanOrEqual(FADE_START_PX);
					const next = levels[index + 1];
					if (next) {
						expect(next.meters % level.meters).toBe(0);
						expect(next.strength).toBeGreaterThanOrEqual(level.strength);
					}
				}
				expect(levels.at(-1)?.strength).toBe(1);
			}),
		);
	});

	it('fades smoothly: strength never jumps by much between nearby zooms', () => {
		fc.assert(
			fc.property(ppm, (pixelsPerMeter) => {
				const a = gridLevels(pixelsPerMeter, FADE_START_PX, FULL_PX);
				const b = gridLevels(pixelsPerMeter * 1.01, FADE_START_PX, FULL_PX);
				for (const level of a) {
					const same = b.find((other) => other.meters === level.meters);
					if (same && same.strength < 1 && level.strength < 1) {
						expect(Math.abs(same.strength - level.strength)).toBeLessThan(0.1);
					}
				}
			}),
		);
	});
});

describe('scaleBar', () => {
	it('spans the finest full-strength grid level, split into the next finer level', () => {
		fc.assert(
			fc.property(ppm, (pixelsPerMeter) => {
				const bar = scaleBar(pixelsPerMeter, FULL_PX);
				const full = gridLevels(pixelsPerMeter, FADE_START_PX, FULL_PX).at(-1);
				expect(bar.meters).toBe(full?.meters);
				expect(bar.widthPx).toBeGreaterThanOrEqual(FULL_PX);
				expect([2, 5]).toContain(bar.segments);
			}),
		);
	});
});

describe('formatDistance', () => {
	it('writes meters, short kilometers with a decimal, and long ones whole', () => {
		expect(formatDistance(250)).toBe('250 m');
		expect(formatDistance(7_440)).toBe('7.4 km');
		expect(formatDistance(500_000)).toBe('500 km');
		expect(formatDistance(1_250_000)).toBe('1,250 km');
	});
});
