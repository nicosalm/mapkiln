import { describe, expect, it } from 'vitest';
import { INK_FILLS } from '../ink-fills';
import { pixelPaths } from '../pixel-runs';
import { CHEST_OPEN } from './chest-open';
import { CHEST_SHUT } from './chest-shut';
import { COMPASS } from './compass';
import { DRAGON } from './dragon';
import { ISLAND } from './island';
import { KEEP } from './keep';
import { SHIP } from './ship';
import { VISTA } from './vista';

const EMPTY = '.';
const RUN = /M(\d+) (\d+)h(\d+)v1h-\d+z/g;

const SCENES = { CHEST_OPEN, CHEST_SHUT, COMPASS, DRAGON, ISLAND, KEEP, SHIP, VISTA };

describe.each(Object.entries(SCENES))('the ink scene %s', (_, rows) => {
	it('is drawn pixel for pixel by its paths', () => {
		const drawn = rows.map((row) => [...row].map(() => EMPTY));
		const keyOf = new Map(Object.entries(INK_FILLS).map(([key, fill]) => [fill, key]));
		for (const { fill, d } of pixelPaths(rows, INK_FILLS))
			for (const [, x, y, width] of d.matchAll(RUN))
				drawn[Number(y)]?.fill(keyOf.get(fill) ?? '', Number(x), Number(x) + Number(width));
		expect(drawn.map((row) => row.join(''))).toEqual(rows);
	});
});
