import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HOME_MAGNIFICATION, MAX_MAGNIFICATION, MIN_MAGNIFICATION, WORLD } from './config';
import {
	centeredView,
	contains,
	mostMagnification,
	panBy,
	pixelsPerMeter,
	screenToWorld,
	viewAcross,
	zoomAt,
} from './view';

const viewport = { widthPx: 1600, heightPx: 1000 };
const screenPoint = fc.record({
	x: fc.double({ min: 0, max: viewport.widthPx, noNaN: true }),
	y: fc.double({ min: 0, max: viewport.heightPx, noNaN: true }),
});
const PRECISION_M = 1e-3;
const center = { x: viewport.widthPx / 2, y: viewport.heightPx / 2 };

describe('view', () => {
	it('keeps the world point under the cursor fixed while zooming in', () => {
		fc.assert(
			fc.property(screenPoint, fc.double({ min: 1, max: 2, noNaN: true }), (screen, factor) => {
				const view = centeredView(WORLD, HOME_MAGNIFICATION);
				const before = screenToWorld(screen, view, WORLD, viewport);
				const zoomed = zoomAt(view, factor, screen, WORLD, viewport);
				const after = screenToWorld(screen, zoomed, WORLD, viewport);
				expect(Math.abs(after.x - before.x)).toBeLessThan(PRECISION_M);
				expect(Math.abs(after.y - before.y)).toBeLessThan(PRECISION_M);
			}),
		);
	});

	it('clamps magnification', () => {
		expect(zoomAt(centeredView(WORLD), 1000, center, WORLD, viewport).magnification).toBe(
			MAX_MAGNIFICATION,
		);
		expect(zoomAt(centeredView(WORLD), 0.001, center, WORLD, viewport).magnification).toBe(
			MIN_MAGNIFICATION,
		);
	});

	it('pans opposite to the drag so content follows the pointer', () => {
		const view = centeredView(WORLD, HOME_MAGNIFICATION);
		const point = { x: 400, y: 300 };
		const before = screenToWorld(point, view, WORLD, viewport);
		const panned = panBy(view, 50, -20, WORLD, viewport);
		const after = screenToWorld({ x: point.x + 50, y: point.y - 20 }, panned, WORLD, viewport);
		expect(after.x).toBeCloseTo(before.x, 3);
		expect(after.y).toBeCloseTo(before.y, 3);
	});

	it('never pans the view center out of the world', () => {
		fc.assert(
			fc.property(
				fc.double({ min: -1e5, max: 1e5, noNaN: true }),
				fc.double({ min: -1e5, max: 1e5, noNaN: true }),
				(dx, dy) => {
					const panned = panBy(centeredView(WORLD, HOME_MAGNIFICATION), dx, dy, WORLD, viewport);
					expect(contains(WORLD, { x: panned.centerX, y: panned.centerY })).toBe(true);
				},
			),
		);
	});

	it('keeps the ground at the middle and its scale when the world’s edges move', () => {
		const sideM = fc.double({ min: 0.3, max: 2, noNaN: true });
		fc.assert(
			fc.property(
				sideM,
				sideM,
				fc.double({ min: 1, max: 8, noNaN: true }),
				(sx, sy, magnification) => {
					const after = {
						minX: WORLD.minX * sx,
						minY: WORLD.minY * sy,
						maxX: WORLD.maxX * sx,
						maxY: WORLD.maxY * sy,
					};
					const before = { ...centeredView(WORLD), magnification };
					const moved = viewAcross(before, WORLD, after, viewport);
					expect(moved.centerX).toBeCloseTo(before.centerX);
					const kept =
						pixelsPerMeter(moved, after, viewport) / pixelsPerMeter(before, WORLD, viewport);
					if (moved.magnification > MIN_MAGNIFICATION && moved.magnification < MAX_MAGNIFICATION) {
						expect(kept).toBeCloseTo(1);
					}
				},
			),
		);
	});

	it('lets every world, whatever its size, be magnified to the same closest scale', () => {
		const sideM = fc.double({ min: 0.05, max: 2, noNaN: true });
		fc.assert(
			fc.property(sideM, sideM, (sx, sy) => {
				const world = {
					minX: WORLD.minX * sx,
					minY: WORLD.minY * sy,
					maxX: WORLD.maxX * sx,
					maxY: WORLD.maxY * sy,
				};
				const most = mostMagnification(world, viewport);
				if (most <= MIN_MAGNIFICATION) return;
				const closest = pixelsPerMeter(
					{ ...centeredView(world), magnification: most },
					world,
					viewport,
				);
				const reference = pixelsPerMeter(
					{ ...centeredView(WORLD), magnification: MAX_MAGNIFICATION },
					WORLD,
					viewport,
				);
				expect(closest / reference).toBeCloseTo(1);
			}),
		);
	});
});
