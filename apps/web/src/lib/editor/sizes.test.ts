import { describe, expect, it } from 'vitest';
import { NAME_SCALES, nextScale, PEAK_SCALES, peakSteps } from './sizes';
import { timesOf } from './times';

describe('sizes set by hand', () => {
	it('step a name from half to twice its size, and say when there is no step left', () => {
		expect(nextScale(1, 1)).toBe(NAME_SCALES[NAME_SCALES.indexOf(1) + 1]);
		expect(nextScale(1, -1)).toBe(NAME_SCALES[NAME_SCALES.indexOf(1) - 1]);
		expect(nextScale(2, 1)).toBeUndefined();
		expect(nextScale(0.5, -1)).toBeUndefined();
		// A size between two steps goes to the nearer one past it.
		expect(nextScale(1.3, 1)).toBe(1.4);
		expect(nextScale(1.3, -1)).toBe(1.2);
	});

	it('are shown as so many times, to a tenth, and every step as it is', () => {
		expect([1, 1.2, 1.5, 10, 16, 0.5].map(timesOf)).toEqual([
			'1.0×',
			'1.2×',
			'1.5×',
			'10.0×',
			'16.0×',
			'0.5×',
		]);
		expect(timesOf(2.25)).toBe('2.3×');
		expect(timesOf(7.16)).toBe('7.2×');
		for (const step of PEAK_SCALES) expect(Number.parseFloat(timesOf(step))).toBe(step);
	});

	it('step a peak on past twice its size, the last step landing on as large as it may grow', () => {
		const small = peakSteps(7.16);
		let scale = 1;
		const taken: number[] = [];
		for (
			let next = nextScale(scale, 1, small);
			next !== undefined;
			next = nextScale(scale, 1, small)
		) {
			taken.push(next);
			scale = next;
		}
		expect(taken.at(-1)).toBe(7.16);
		expect(taken).toEqual([...PEAK_SCALES.filter((each) => each > 1 && each < 7.16), 7.16]);
		// A large peak may grow only so far.
		expect(nextScale(2, 1, peakSteps(2))).toBeUndefined();
		expect(nextScale(1.9, 1, peakSteps(2.1))).toBe(2);
		expect(nextScale(2, 1, peakSteps(2.1))).toBe(2.1);
		expect(nextScale(0.55, -1, peakSteps(2))).toBe(0.5);
	});
});
