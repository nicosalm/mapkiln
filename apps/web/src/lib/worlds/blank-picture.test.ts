import { describe, expect, it } from 'vitest';
import { oneColor } from './blank-picture';

const SEA = [47, 93, 138, 255];
const LAND = [201, 210, 160, 255];
const pixels = (...samples: number[][]) => new Uint8ClampedArray(samples.flat());

describe('a picture of one color', () => {
	it('is one whose every sample is the first sample’s color', () => {
		expect(oneColor(pixels(SEA, SEA, SEA, SEA))).toBe(true);
		expect(oneColor(pixels(SEA))).toBe(true);
	});

	it('is still one where compression has moved a channel a hair', () => {
		const [red = 0, green = 0, blue = 0, opacity = 0] = SEA;
		expect(oneColor(pixels(SEA, [red + 2, green - 3, blue + 1, opacity], SEA))).toBe(true);
	});

	it('is not one where a single sample is land', () => {
		expect(oneColor(pixels(SEA, SEA, LAND, SEA))).toBe(false);
		expect(oneColor(pixels(SEA, SEA, SEA, LAND))).toBe(false);
	});
});
