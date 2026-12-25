import { area, ClipType, FillRule, intersect, type Paths64, type Rect64 } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ringToPath } from './geometry';
import { landFills, landIn } from './near-land';
import { apply } from './surface';
import { circle } from './test-fixtures';

const disc = (x: number, y: number, radius: number) => ringToPath(circle(x, y, radius), 1, 0);
const boxAt = (x: number, y: number, half: number): Rect64 => ({
	left: x - half,
	top: y - half,
	right: x + half,
	bottom: y + half,
});

/** An island with a lake in it, and an islet in the lake. */
const ISLE = 10_000;
const LAKE = 4_000;
const ISLET = 1_000;
const LAND: Paths64 = apply(
	ClipType.Difference,
	[disc(0, 0, ISLE)],
	apply(ClipType.Difference, [disc(0, 0, LAKE)], [disc(0, 0, ISLET)]),
);
const SMALL = 100;

const areaOf = (paths: Paths64) => paths.reduce((sum, ring) => sum + area(ring), 0);

describe('the land in a box', () => {
	it('fills a box inland, and leaves one at sea or in a lake empty', () => {
		expect(landFills(LAND, boxAt((ISLE + LAKE) / 2, 0, SMALL))).toBe(true);
		expect(landFills(LAND, boxAt(0, 0, SMALL))).toBe(true);
		expect(landFills(LAND, boxAt((LAKE + ISLET) / 2, 0, SMALL))).toBe(false);
		expect(landFills(LAND, boxAt(ISLE * 2, 0, SMALL))).toBe(false);
		expect(landFills([], boxAt(0, 0, SMALL))).toBe(false);
	});

	it('does neither where a coast runs through the box', () => {
		expect(landFills(LAND, boxAt(ISLE, 0, SMALL))).toBeUndefined();
		expect(landFills(LAND, boxAt(0, LAKE, SMALL))).toBeUndefined();
		// The islet and its lake lie in the box whole.
		expect(landFills(LAND, boxAt(0, 0, (ISLE + LAKE) / 2))).toBeUndefined();
	});

	it('covers what the whole coast covers of the box', () => {
		const place = fc.integer({ min: -ISLE * 1.5, max: ISLE * 1.5 });
		fc.assert(
			fc.property(place, place, fc.integer({ min: 1, max: ISLE }), (x, y, half) => {
				const { left, top, right, bottom } = boxAt(x, y, half);
				const box = [
					{ x: left, y: top },
					{ x: right, y: top },
					{ x: right, y: bottom },
					{ x: left, y: bottom },
				];
				const inBox = (land: Paths64) => areaOf(intersect([box], land, FillRule.NonZero));
				// Where the coast crosses a side of the box it is cut at a whole unit.
				const rounding = half * 8;
				const apart = inBox(landIn(LAND, boxAt(x, y, half))) - inBox(LAND);
				expect(Math.abs(apart)).toBeLessThanOrEqual(rounding);
			}),
		);
	});
});
