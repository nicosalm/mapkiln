// A glyph's signed distance field: for each pixel of a small grid round the glyph, how far its
// middle lies from the outline, positive inside. A screen draws text from it at any size, its
// edge crisp where the field crosses the middle value, and a halo where it is a little lower.
import type { Contours } from './face';

export interface GlyphField {
	width: number;
	height: number;
	/** Where the grid's left and top edges lie from the glyph's origin, in pixels with y down. */
	left: number;
	top: number;
	/**
	 * One byte to a pixel, row by row from the top: 128 on the outline, more inside and less
	 * outside, by 128 over the spread.
	 */
	data: Uint8Array;
}

const BYTE_MAX = 255;
const HALF = 0.5;
/** A segment is four numbers: ax, ay, bx, by. */
const SEGMENT_STRIDE = 4;

/**
 * The segments near each of the square cells, `cellPx` wide, that a grid is cut into: those
 * that cross the cell or one beside it. Any segment within `cellPx` of a point of a cell is
 * among them, so with cells as wide as the spread a pixel is measured against every segment
 * that can say anything of it, and against few of the others.
 */
function segmentsNear(
	segments: readonly number[],
	left: number,
	top: number,
	columns: number,
	rows: number,
	cellPx: number,
): Int32Array[] {
	const count = segments.length / SEGMENT_STRIDE;
	const column = (x: number) => Math.min(columns - 1, Math.max(0, Math.floor((x - left) / cellPx)));
	const row = (y: number) => Math.min(rows - 1, Math.max(0, Math.floor((y - top) / cellPx)));
	// The cells each segment's box crosses: fromI, toI, fromJ, toJ.
	const spans = new Int32Array(count * SEGMENT_STRIDE);
	for (let s = 0; s < count; s++) {
		const at = s * SEGMENT_STRIDE;
		const ax = segments[at] ?? 0;
		const ay = segments[at + 1] ?? 0;
		const bx = segments[at + 2] ?? 0;
		const by = segments[at + 3] ?? 0;
		spans[at] = column(Math.min(ax, bx));
		spans[at + 1] = column(Math.max(ax, bx));
		spans[at + 2] = row(Math.min(ay, by));
		spans[at + 3] = row(Math.max(ay, by));
	}
	const near: Int32Array[] = [];
	const found = new Int32Array(count);
	for (let j = 0; j < rows; j++) {
		for (let i = 0; i < columns; i++) {
			let n = 0;
			for (let s = 0; s < count; s++) {
				const at = s * SEGMENT_STRIDE;
				if (
					(spans[at] ?? 0) <= i + 1 &&
					(spans[at + 1] ?? 0) >= i - 1 &&
					(spans[at + 2] ?? 0) <= j + 1 &&
					(spans[at + 3] ?? 0) >= j - 1
				) {
					found[n++] = at;
				}
			}
			near.push(found.slice(0, n));
		}
	}
	return near;
}

/**
 * The field of a glyph's outline drawn `pxPerUnit` pixels to each font unit, reaching
 * `spreadPx` past the ink on every side. A glyph with no ink has an empty field.
 */
export function glyphField(contours: Contours, pxPerUnit: number, spreadPx: number): GlyphField {
	// Segments in the field's pixels, y down: ax, ay, bx, by.
	const segments: number[] = [];
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const contour of contours) {
		const n = contour.length / 2;
		for (let k = 0; k < n; k++) {
			const next = (k + 1) % n;
			const ax = (contour[k * 2] ?? 0) * pxPerUnit;
			const ay = -(contour[k * 2 + 1] ?? 0) * pxPerUnit;
			segments.push(
				ax,
				ay,
				(contour[next * 2] ?? 0) * pxPerUnit,
				-(contour[next * 2 + 1] ?? 0) * pxPerUnit,
			);
			minX = Math.min(minX, ax);
			maxX = Math.max(maxX, ax);
			minY = Math.min(minY, ay);
			maxY = Math.max(maxY, ay);
		}
	}
	if (segments.length === 0)
		return { width: 0, height: 0, left: 0, top: 0, data: new Uint8Array(0) };
	const left = Math.floor(minX - spreadPx);
	const top = Math.floor(minY - spreadPx);
	const width = Math.ceil(maxX + spreadPx) - left;
	const height = Math.ceil(maxY + spreadPx) - top;
	const data = new Uint8Array(width * height);
	// No pixel farther than the spread from the outline reads otherwise than one at the spread:
	// each is measured against the segments near its cell alone.
	const cellPx = Math.max(spreadPx, 1);
	const columns = Math.ceil(width / cellPx);
	const near = segmentsNear(segments, left, top, columns, Math.ceil(height / cellPx), cellPx);
	const farthest = spreadPx * spreadPx;
	const crossings: number[] = [];
	for (let j = 0; j < height; j++) {
		const y = top + j + HALF;
		const cellRow = Math.floor((j + HALF) / cellPx) * columns;
		// Where each edge crosses this row, and which way: the winding inside the outline is not zero.
		crossings.length = 0;
		for (let s = 0; s < segments.length; s += SEGMENT_STRIDE) {
			const ay = segments[s + 1] ?? 0;
			const by = segments[s + 3] ?? 0;
			if (ay > y === by > y) continue;
			const ax = segments[s] ?? 0;
			const bx = segments[s + 2] ?? 0;
			crossings.push(ax + ((y - ay) * (bx - ax)) / (by - ay), by > ay ? 1 : -1);
		}
		const order = Array.from({ length: crossings.length / 2 }, (_, k) => k).sort(
			(p, q) => (crossings[p * 2] ?? 0) - (crossings[q * 2] ?? 0),
		);
		let next = 0;
		let winding = 0;
		for (let i = 0; i < width; i++) {
			const x = left + i + HALF;
			while (next < order.length && (crossings[(order[next] ?? 0) * 2] ?? 0) <= x) {
				winding += crossings[(order[next] ?? 0) * 2 + 1] ?? 0;
				next++;
			}
			let nearest = farthest;
			const beside = near[cellRow + Math.floor((i + HALF) / cellPx)];
			if (!beside) continue;
			for (let k = 0; k < beside.length; k++) {
				const s = beside[k] ?? 0;
				const ax = segments[s] ?? 0;
				const ay = segments[s + 1] ?? 0;
				const dx = (segments[s + 2] ?? 0) - ax;
				const dy = (segments[s + 3] ?? 0) - ay;
				const lengthSquared = dx * dx + dy * dy;
				const t =
					lengthSquared > 0
						? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / lengthSquared))
						: 0;
				const ex = x - ax - dx * t;
				const ey = y - ay - dy * t;
				nearest = Math.min(nearest, ex * ex + ey * ey);
			}
			const distance = winding !== 0 ? Math.sqrt(nearest) : -Math.sqrt(nearest);
			const value = Math.min(1, Math.max(0, HALF + distance / (2 * spreadPx)));
			data[j * width + i] = Math.round(value * BYTE_MAX);
		}
	}
	return { width, height, left, top, data };
}
