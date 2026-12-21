import { describe, expect, it } from 'vitest';
import { contrast, hexOf, rgbOf } from './contrast';

const BLACK = [0, 0, 0] as const;
const WHITE = [255, 255, 255] as const;
const MOST_CONTRAST = 21;

describe('contrast', () => {
	it('tells black from white as far apart as two colors can be, either way round', () => {
		expect(contrast(BLACK, WHITE)).toBeCloseTo(MOST_CONTRAST);
		expect(contrast(WHITE, BLACK)).toBeCloseTo(MOST_CONTRAST);
		expect(contrast(WHITE, WHITE)).toBe(1);
	});

	it('reads a hex color as its channels and writes them back the same', () => {
		expect(rgbOf('#34699a')).toEqual([0x34, 0x69, 0x9a]);
		expect(hexOf(rgbOf('#34699a'))).toBe('#34699a');
		expect(hexOf([0.4, 15.6, 255])).toBe('#0010ff');
	});
});
