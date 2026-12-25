/** What each character of a sprite's rows is colored; any other is left clear. */
export type PixelFills = Readonly<Record<string, string>>;

/** A run of one color along a row: one rect to draw it. */
export interface PixelRun {
	x: number;
	y: number;
	width: number;
	fill: string;
}

/** A sprite as runs of one color, a rect each, so it is drawn in few shapes. */
export function pixelRuns(rows: readonly string[], fills: PixelFills): PixelRun[] {
	const runs: PixelRun[] = [];
	rows.forEach((row, y) => {
		let x = 0;
		while (x < row.length) {
			const pixel = row[x] ?? '';
			let width = 1;
			while (row[x + width] === pixel) width++;
			const fill = fills[pixel];
			if (fill) runs.push({ x, y, width, fill });
			x += width;
		}
	});
	return runs;
}

/**
 * A sprite without the empty rows over and under what is drawn, for one that stands by itself:
 * scenes that take each other's place are drawn on one canvas, whose empty rows would set it low.
 */
export function drawnRows(rows: readonly string[]): readonly string[] {
	const drawn = rows.map((row) => /[^.]/.test(row));
	return rows.slice(drawn.indexOf(true), drawn.lastIndexOf(true) + 1);
}

/** A sprite as one path a color, for one whose dither would take thousands of rects. */
export function pixelPaths(
	rows: readonly string[],
	fills: PixelFills,
): { fill: string; d: string }[] {
	const paths = new Map<string, string>();
	for (const { x, y, width, fill } of pixelRuns(rows, fills))
		paths.set(fill, `${paths.get(fill) ?? ''}M${x} ${y}h${width}v1h-${width}z`);
	return [...paths].map(([fill, d]) => ({ fill, d }));
}
