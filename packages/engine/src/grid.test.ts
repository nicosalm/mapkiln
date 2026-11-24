import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cropGrid, type Grid, maskWords, wholeWords, windowDigest } from './grid';

const CELL_M = 1_000;
const MOST_CELLS = 40;

/** A region whole words wide, a mask over it, and a window somewhere inside it. */
const cases = fc
	.record({
		width: fc.integer({ min: 1, max: MOST_CELLS }).map(wholeWords),
		height: fc.integer({ min: 1, max: MOST_CELLS }),
		originI: fc.integer({ min: -MOST_CELLS, max: MOST_CELLS }),
		originJ: fc.integer({ min: -MOST_CELLS, max: MOST_CELLS }),
	})
	.chain(({ width, height, originI, originJ }) =>
		fc.record({
			region: fc.constant<Grid>({ cell: CELL_M, originI, originJ, width, height }),
			cells: fc.uint8Array({ minLength: width * height, maxLength: width * height, max: 1 }),
			left: fc.integer({ min: 0, max: width - 1 }),
			top: fc.integer({ min: 0, max: height - 1 }),
			spanI: fc.integer({ min: 1, max: width }),
			spanJ: fc.integer({ min: 1, max: height }),
			flip: fc.integer({ min: 0, max: width * height - 1 }),
		}),
	)
	.map(({ region, cells, left, top, spanI, spanJ, flip }) => ({
		region,
		// A copy with its own buffer, as masks have.
		mask: Uint8Array.from(cells),
		window: {
			cell: CELL_M,
			originI: region.originI + left,
			originJ: region.originJ + top,
			width: Math.min(spanI, region.width - left),
			height: Math.min(spanJ, region.height - top),
		} satisfies Grid,
		flip,
	}));

function digest(region: Grid, mask: Uint8Array, window: Grid) {
	return windowDigest(region, [maskWords(mask)], window);
}

describe('windowDigest', () => {
	it('says whether any cell of the window is set', () => {
		fc.assert(
			fc.property(cases, ({ region, mask, window }) => {
				expect(digest(region, mask, window).any).toBe(cropGrid(region, mask, window).includes(1));
			}),
		);
	});

	it('changes with a cell inside the window and with no cell outside it', () => {
		fc.assert(
			fc.property(cases, ({ region, mask, window, flip }) => {
				const before = digest(region, mask, window);
				const changed = Uint8Array.from(mask);
				changed[flip] = 1 - (changed[flip] ?? 0);
				const after = digest(region, changed, window);
				const i = region.originI + (flip % region.width) - window.originI;
				const j = region.originJ + Math.floor(flip / region.width) - window.originJ;
				const inside = i >= 0 && i < window.width && j >= 0 && j < window.height;
				expect(after.a !== before.a || after.b !== before.b).toBe(inside);
			}),
		);
	});

	it('tells masks apart by which of them a cell is set in', () => {
		const region: Grid = { cell: CELL_M, originI: 0, originJ: 0, width: 8, height: 2 };
		const empty = new Uint8Array(16);
		const set = Uint8Array.from(empty);
		set[5] = 1;
		const first = windowDigest(region, [maskWords(set), maskWords(empty)], region);
		const second = windowDigest(region, [maskWords(empty), maskWords(set)], region);
		expect([first.a, first.b]).not.toEqual([second.a, second.b]);
	});
});
