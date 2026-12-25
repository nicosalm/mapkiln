// Works out which rows of a long list are near the part of it that shows (`windowed-rows.svelte`).
// Every row has the same height, so where the list and its scroller stand is enough to tell.

/** The top and bottom edges of an element in the window. */
export interface Edges {
	top: number;
	bottom: number;
}

/** A run of rows: from the first index up to the one after the last. */
export interface RowRange {
	from: number;
	to: number;
}

/**
 * How many rows are drawn past each end of what shows. A quick scroll, or the Tab key, then finds
 * the next row already there.
 */
export const ROWS_BEYOND = 12;

/** The rows of a list that are near what its scroller shows. */
export function rowsNear(list: Edges, scroller: Edges, count: number): RowRange {
	const rowPx = (list.bottom - list.top) / count;
	// An empty or hidden list has no height, and no rows to draw.
	if (!(rowPx > 0)) return { from: 0, to: 0 };
	const inList = (index: number) => Math.min(count, Math.max(0, index));
	return {
		from: inList(Math.floor((scroller.top - list.top) / rowPx) - ROWS_BEYOND),
		to: inList(Math.ceil((scroller.bottom - list.top) / rowPx) + ROWS_BEYOND),
	};
}
