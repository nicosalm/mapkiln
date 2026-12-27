import { MM_PER_PT } from '@map/engine';
import type { Bounds } from '@map/scene';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { METERS_PER_MM, OVERVIEW_BELOW_MAGNIFICATION, WORLD } from './config';
import { FRAMING, viewOfSubject } from './framing';
import {
	boundsAt,
	clearMiddle,
	clearOf,
	homeMagnification,
	mostMagnification,
	type Point,
	pixelsPerMeter,
	worldToScreen,
} from './view';

const CAPITAL_PT = 9.5;
const VILLAGE_PT = 6.5;
const canvases = fc.record({
	widthPx: fc.integer({ min: 700, max: 2_600 }),
	heightPx: fc.integer({ min: 480, max: 1_400 }),
	coveredPx: fc.constantFrom(0, 300),
});
const inland = fc.record({
	x: fc.integer({ min: WORLD.minX / 2, max: WORLD.maxX / 2 }),
	y: fc.integer({ min: WORLD.minY / 2, max: WORLD.maxY / 2 }),
});
const area = (at: Point, across: number, tall: number): Bounds => ({
	minX: at.x - across / 2,
	maxX: at.x + across / 2,
	minY: at.y - tall / 2,
	maxY: at.y + tall / 2,
});
const place = (at: Point, namePt = VILLAGE_PT) => ({ covers: boundsAt(at), namePt });
/** Three names close by, so that none of them holds the view back. */
const beside = ({ x, y }: Point) => [-1, 1, 2].map((k) => ({ x: x + k * 100_000, y }));

describe('the view something is framed in', () => {
	it('has all of it in view, in the middle of the clear part of the canvas', () => {
		const size = fc.integer({ min: 0, max: 3_000_000 });
		fc.assert(
			fc.property(canvases, inland, size, size, (port, at, across, tall) => {
				const view = viewOfSubject({ covers: area(at, across, tall) }, beside(at), WORLD, port);
				const shown = worldToScreen(at, view, WORLD, port);
				const middle = clearMiddle(port);
				expect(Math.hypot(shown.x - middle.x, shown.y - middle.y)).toBeLessThan(0.01);
				const clear = clearOf(port);
				const ppm = pixelsPerMeter(view, WORLD, port);
				// A whole world may be farther than the map goes, which then shows as much as it can.
				if (view.magnification > 1) {
					expect(across * ppm).toBeLessThanOrEqual(clear.widthPx * FRAMING.share * 1.001);
					expect(tall * ppm).toBeLessThanOrEqual(clear.heightPx * FRAMING.share * 1.001);
				}
			}),
		);
	});

	it('shows a village closer than a capital, each with its name as large as a heading', () => {
		const at = { x: 0, y: 0 };
		const port = { widthPx: 1_440, heightPx: 852 };
		const namePx = (pt: number) => {
			const view = viewOfSubject(place(at, pt), beside(at), WORLD, port);
			return pixelsPerMeter(view, WORLD, port) * METERS_PER_MM * MM_PER_PT * pt;
		};
		expect(namePx(VILLAGE_PT)).toBeCloseTo(FRAMING.namePx);
		expect(namePx(CAPITAL_PT)).toBeCloseTo(FRAMING.namePx);
	});

	it('backs out for the names round it, until as far as every name is shown from', () => {
		const names = fc.array(inland, { minLength: 3, maxLength: 12 });
		fc.assert(
			fc.property(canvases, inland, names, (port, at, others) => {
				const view = viewOfSubject(place(at), others, WORLD, port);
				const { widthPx, heightPx } = clearOf(port);
				const inView = others.filter((name) => {
					const { x, y } = worldToScreen(name, view, WORLD, port);
					return x >= 0 && x <= widthPx && y >= 0 && y <= heightPx;
				});
				const home = homeMagnification(WORLD, port);
				if (view.magnification > home * 1.001)
					expect(inView.length).toBeGreaterThanOrEqual(FRAMING.names);
				else expect(view.magnification).toBeCloseTo(home);
			}),
		);
	});

	it('never lands on a place in the overview, where places are not named, in a world of any size', () => {
		const side = fc.integer({ min: 200_000, max: 16_000_000 });
		fc.assert(
			fc.property(canvases, side, side, (port, across, tall) => {
				const world = area({ x: 0, y: 0 }, across, tall);
				const { magnification } = viewOfSubject(place({ x: 0, y: 0 }), [], world, port);
				const least = Math.min(mostMagnification(world, port), OVERVIEW_BELOW_MAGNIFICATION);
				expect(magnification).toBeGreaterThanOrEqual(least);
			}),
		);
	});
});
