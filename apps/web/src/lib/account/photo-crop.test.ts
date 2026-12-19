import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CROP, cropOf, dragged, squareOf, zoomed } from './photo-crop';

const FRAME_PT = 288;
const inside = (crop: ReturnType<typeof cropOf>) => {
	const { x, y, side } = squareOf(crop);
	const EPSILON = 1e-9;
	return (
		x >= -EPSILON &&
		y >= -EPSILON &&
		x + side <= crop.widthPx + EPSILON &&
		y + side <= crop.heightPx + EPSILON
	);
};

describe('the crop of a photo', () => {
	it('frames a picture whole along its shorter side, centered', () => {
		expect(squareOf(cropOf(400, 300))).toEqual({ x: 50, y: 0, side: 300 });
		expect(squareOf(cropOf(300, 400))).toEqual({ x: 0, y: 50, side: 300 });
	});

	it('follows a drag, the picture moving with the pointer', () => {
		const crop = zoomed(cropOf(400, 400), 2);
		const moved = dragged(crop, 36, 0, FRAME_PT);
		expect(squareOf(moved).x).toBeCloseTo(squareOf(crop).x - 36 * (200 / FRAME_PT));
	});

	it('keeps its square inside the picture and its zoom in range, whatever is done to it', () => {
		const step = fc.oneof(
			fc.record({
				drag: fc.tuple(
					fc.double({ min: -2000, max: 2000, noNaN: true }),
					fc.double({ min: -2000, max: 2000, noNaN: true }),
				),
			}),
			fc.record({ zoom: fc.double({ min: -10, max: 10, noNaN: true }) }),
		);
		fc.assert(
			fc.property(
				fc.integer({ min: 1, max: 5000 }),
				fc.integer({ min: 1, max: 5000 }),
				fc.array(step),
				(width, height, steps) => {
					let crop = cropOf(width, height);
					for (const one of steps) {
						crop =
							'drag' in one
								? dragged(crop, one.drag[0], one.drag[1], FRAME_PT)
								: zoomed(crop, one.zoom);
						expect(inside(crop)).toBe(true);
						expect(crop.zoom).toBeGreaterThanOrEqual(CROP.minZoom);
						expect(crop.zoom).toBeLessThanOrEqual(CROP.maxZoom);
					}
				},
			),
		);
	});
});
