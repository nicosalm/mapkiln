import type { Paths64 } from 'clipper2-ts';
import { describe, expect, it } from 'vitest';
import { pathsDigest } from './geometry';

const square = (side: number): Paths64 => [
	[
		{ x: 0, y: 0 },
		{ x: side, y: 0 },
		{ x: side, y: side },
		{ x: 0, y: side },
	],
];

describe("an outline's digest", () => {
	it('is the same for the same points, whichever outline holds them, and another for others', () => {
		const outline = square(10);
		expect(pathsDigest(outline)).toBe(pathsDigest(square(10)));
		expect(pathsDigest(outline)).not.toBe(pathsDigest(square(11)));
		expect(pathsDigest(outline)).not.toBe(pathsDigest([...square(10), ...square(10)]));
		expect(pathsDigest([])).not.toBe(pathsDigest(outline));
	});
});
