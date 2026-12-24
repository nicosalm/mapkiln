import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { hexCode, hexOfHsv, hsvOfHex } from './hsv';

describe('hex codes', () => {
	it('are read as people write them, and nothing else is', () => {
		expect(['#1D5FBF', '1d5fbf', ' #1bf ', 'fff'].map(hexCode)).toEqual([
			'#1d5fbf',
			'#1d5fbf',
			'#11bbff',
			'#ffffff',
		]);
		expect(['', '#12', '#12345', 'navy', '#gggggg'].map(hexCode)).toEqual(Array(5).fill(undefined));
	});

	it('come back the same from hue, saturation and brightness', () => {
		fc.assert(
			fc.property(fc.integer({ min: 0, max: 0xffffff }), (value) => {
				const hex = `#${value.toString(16).padStart(6, '0')}`;
				expect(hexOfHsv(hsvOfHex(hex))).toBe(hex);
			}),
		);
	});
});
