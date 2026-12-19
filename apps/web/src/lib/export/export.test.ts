import { describe, expect, it } from 'vitest';
import { IMAGE_SIZES, pixelsFor } from './export';

describe('pixelsFor', () => {
	it('gives an image the shape of what it shows, its longer side the size asked', () => {
		const wide = { minX: -4_000_000, minY: -2_000_000, maxX: 4_000_000, maxY: 2_000_000 };
		expect(IMAGE_SIZES.map(({ longSidePx }) => pixelsFor(wide, longSidePx))).toEqual([
			{ widthPx: 2048, heightPx: 1024 },
			{ widthPx: 4096, heightPx: 2048 },
			{ widthPx: 8192, heightPx: 4096 },
		]);
		expect(pixelsFor({ minX: 0, minY: 0, maxX: 3, maxY: 1 }, 4096)).toEqual({
			widthPx: 4096,
			heightPx: 1365,
		});
	});

	it('keeps a tall world to the size asked, however tall it is', () => {
		const tall = { minX: 0, minY: 0, maxX: 200_000, maxY: 16_000_000 };
		expect(pixelsFor(tall, 8192)).toEqual({ widthPx: 102, heightPx: 8192 });
	});
});
