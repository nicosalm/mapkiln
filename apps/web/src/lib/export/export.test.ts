import { describe, expect, it } from 'vitest';
import { heightFor, IMAGE_SIZES } from './export';

describe('heightFor', () => {
	it('gives an image the shape of what it shows', () => {
		const bounds = { minX: -4_000_000, minY: -2_000_000, maxX: 4_000_000, maxY: 2_000_000 };
		expect(IMAGE_SIZES.map(({ widthPx }) => heightFor(bounds, widthPx))).toEqual([
			1024, 2048, 4096,
		]);
		expect(heightFor({ minX: 0, minY: 0, maxX: 3, maxY: 1 }, 4096)).toBe(1365);
	});
});
