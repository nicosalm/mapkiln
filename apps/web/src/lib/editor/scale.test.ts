import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatArea, formatDistance, gridLevels, scaleBar } from './scale';

const FADE_START_PX = 10;
const FULL_PX = 40;
const ROUND = /^(1|5)0*$/;
const ppm = fc.double({ min: 1e-6, max: 1, noNaN: true });

describe('gridLevels', () => {
	it('returns round, nested levels from faint to the first full-strength one', () => {
		fc.assert(
			fc.property(ppm, (pixelsPerMeter) => {
				const levels = gridLevels(pixelsPerMeter, FADE_START_PX, FULL_PX, 'km');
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
				const a = gridLevels(pixelsPerMeter, FADE_START_PX, FULL_PX, 'km');
				const b = gridLevels(pixelsPerMeter * 1.01, FADE_START_PX, FULL_PX, 'km');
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
				const bar = scaleBar(pixelsPerMeter, FULL_PX, 'km');
				const full = gridLevels(pixelsPerMeter, FADE_START_PX, FULL_PX, 'km').at(-1);
				expect(bar.meters).toBe(full?.meters);
				expect(bar.widthPx).toBeGreaterThanOrEqual(FULL_PX);
				expect([2, 5]).toContain(bar.segments);
			}),
		);
	});
});

describe('formatDistance', () => {
	it('writes meters, short kilometers with a decimal, and long ones whole', () => {
		expect(formatDistance(250, 'km')).toBe('250 m');
		expect(formatDistance(7_440, 'km')).toBe('7.4 km');
		expect(formatDistance(500_000, 'km')).toBe('500 km');
		expect(formatDistance(1_250_000, 'km')).toBe('1,250 km');
	});
});

describe('in miles', () => {
	const METERS_PER_MILE = 1609.344;
	/** 1 or 5 times a power of ten, tenths of a mile and less included. */
	const ROUND_MILES = /^(0\.0*)?(1|5)0*$/;

	it('rounds the grid and the scale bar to round miles, each level dividing the next', () => {
		fc.assert(
			fc.property(ppm, (pixelsPerMeter) => {
				const levels = gridLevels(pixelsPerMeter, FADE_START_PX, FULL_PX, 'mi');
				for (const [index, level] of levels.entries()) {
					expect(String(Number((level.meters / METERS_PER_MILE).toPrecision(6)))).toMatch(
						ROUND_MILES,
					);
					const next = levels[index + 1];
					if (next)
						expect(Number.isInteger(Math.round((next.meters / level.meters) * 1e6) / 1e6)).toBe(
							true,
						);
				}
				expect(scaleBar(pixelsPerMeter, FULL_PX, 'mi').meters).toBe(levels.at(-1)?.meters);
			}),
		);
	});

	it('writes feet for the shortest distances, then miles', () => {
		expect(formatDistance(30, 'mi')).toBe('98 ft');
		expect(formatDistance(7_440, 'mi')).toBe('4.6 mi');
		expect(formatDistance(500 * METERS_PER_MILE, 'mi')).toBe('500 mi');
	});
});

it('writes an area to three figures, in the world’s units', () => {
	expect(formatArea(849_600_000, 'km')).toBe('850 km²');
	expect(formatArea(5_157_000_000_000, 'km')).toBe('5.16 million km²');
	expect(formatArea(5_157_000_000_000, 'mi')).toBe('1.99 million sq mi');
});
