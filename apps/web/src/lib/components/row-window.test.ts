import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ROWS_BEYOND, rowsNear } from './row-window';

const ROW_PX = 32;
const VIEW = { top: 100, bottom: 100 + ROW_PX * 20 };
/** A list of rows that starts this many rows below the top of the view. */
const listAt = (rowsDown: number, count: number) => {
	const top = VIEW.top + rowsDown * ROW_PX;
	return { top, bottom: top + count * ROW_PX };
};

describe('the rows near what a scroller shows', () => {
	it('are the rows that show and a few past each end', () => {
		expect(rowsNear(listAt(-500, 2_000), VIEW, 2_000)).toEqual({
			from: 500 - ROWS_BEYOND,
			to: 520 + ROWS_BEYOND,
		});
	});

	it('stop at the ends of the list', () => {
		expect(rowsNear(listAt(0, 2_000), VIEW, 2_000).from).toBe(0);
		expect(rowsNear(listAt(-1_980, 2_000), VIEW, 2_000).to).toBe(2_000);
		expect(rowsNear(listAt(2, 5), VIEW, 5)).toEqual({ from: 0, to: 5 });
	});

	it('are none where the list is far out of view, empty or hidden', () => {
		const drawn = ({ from, to }: { from: number; to: number }) => Math.max(0, to - from);
		expect(drawn(rowsNear(listAt(500, 100), VIEW, 100))).toBe(0);
		expect(drawn(rowsNear(listAt(-500, 100), VIEW, 100))).toBe(0);
		expect(drawn(rowsNear(listAt(0, 0), VIEW, 0))).toBe(0);
		expect(drawn(rowsNear({ top: 0, bottom: 0 }, VIEW, 100))).toBe(0);
	});

	it('hold every row that shows, wherever the list is scrolled to', () => {
		const count = fc.integer({ min: 1, max: 5_000 });
		const downPx = fc.integer({ min: -200_000, max: 2_000 });
		fc.assert(
			fc.property(count, downPx, (rows, down) => {
				const top = VIEW.top + down;
				const list = { top, bottom: top + rows * ROW_PX };
				const { from, to } = rowsNear(list, VIEW, rows);
				const first = Math.max(0, Math.floor((VIEW.top - top) / ROW_PX));
				const last = Math.min(rows, Math.ceil((VIEW.bottom - top) / ROW_PX));
				for (let row = first; row < last; row++) {
					expect(row).toBeGreaterThanOrEqual(from);
					expect(row).toBeLessThan(to);
				}
			}),
		);
	});
});
