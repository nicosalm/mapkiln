import { describe, expect, it } from 'vitest';
import { glyphField } from './field';
import { testFaces } from './testing';

const MIDDLE = 128;
const BYTE_MAX = 255;
/** A square 10 units a side, its corners at (0, 0) and (10, 10), y up. */
const SQUARE = [Float64Array.from([0, 0, 10, 0, 10, 10, 0, 10])];

/** The distance a field says at a pixel, in pixels: positive inside. */
function distanceAt(
	field: ReturnType<typeof glyphField>,
	i: number,
	j: number,
	spreadPx: number,
): number {
	return ((field.data[j * field.width + i] ?? 0) / BYTE_MAX - 0.5) * 2 * spreadPx;
}

describe('glyph fields', () => {
	it('reaches the spread past the ink on every side', () => {
		const field = glyphField(SQUARE, 2, 4);
		// The square is 20 pixels across, y down from -20 to 0.
		expect(field.left).toBe(-4);
		expect(field.top).toBe(-24);
		expect(field.width).toBe(28);
		expect(field.height).toBe(28);
	});

	it('is the distance to the outline, positive inside and negative outside', () => {
		const spread = 8;
		const field = glyphField(SQUARE, 2, spread);
		for (let j = 0; j < field.height; j++) {
			for (let i = 0; i < field.width; i++) {
				const x = field.left + i + 0.5;
				const y = field.top + j + 0.5;
				const inside = x > 0 && x < 20 && y > -20 && y < 0;
				const dx = Math.max(0 - x, 0, x - 20);
				const dy = Math.max(-20 - y, 0, y - 0);
				const exact = inside ? Math.min(x, 20 - x, -y, y + 20) : -Math.hypot(dx, dy);
				const clamped = Math.max(-spread, Math.min(spread, exact));
				expect(Math.abs(distanceAt(field, i, j, spread) - clamped)).toBeLessThanOrEqual(
					(2 * spread) / BYTE_MAX,
				);
			}
		}
	});

	it('leaves an o open in its counter', async () => {
		const regular = (await testFaces()).get('kiln-sans-regular');
		if (!regular) throw new Error('the regular face is missing');
		const o = regular.glyphOf('o'.codePointAt(0) ?? 0);
		const box = regular.box(o);
		const scale = 64 / regular.unitsPerEm;
		const field = glyphField(regular.contours(o), scale, 8);
		const at = (x: number, y: number) =>
			field.data[
				(Math.floor(-y * scale) - field.top) * field.width + (Math.floor(x * scale) - field.left)
			] ?? 0;
		const middleX = (box.minX + box.maxX) / 2;
		const middleY = (box.minY + box.maxY) / 2;
		expect(at(middleX, middleY)).toBeLessThan(MIDDLE);
		// The ring of ink round the counter is inside.
		expect(at(middleX, box.maxY - 20)).toBeGreaterThan(MIDDLE);
	});

	it('is empty for a glyph with no ink', () => {
		expect(glyphField([], 1, 8)).toEqual({
			width: 0,
			height: 0,
			left: 0,
			top: 0,
			data: new Uint8Array(0),
		});
	});
});
