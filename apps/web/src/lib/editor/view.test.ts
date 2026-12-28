import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
	HOME_MAGNIFICATION,
	MAX_MAGNIFICATION,
	MIN_MAGNIFICATION,
	WORLD,
	ZOOM_CARD_REACH,
} from './config';
import {
	centeredAcross,
	centeredView,
	clearMiddle,
	clearOf,
	contains,
	fittedView,
	isFitted,
	leastMagnification,
	legendCovered,
	mostMagnification,
	openingView,
	panBy,
	pixelsPerMeter,
	screenToWorld,
	viewAbout,
	viewAcross,
	worldToScreen,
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

	describe('beside a panel', () => {
		/** A canvas with a panel over up to half of it. */
		const covered = fc
			.record({
				widthPx: fc.integer({ min: 700, max: 3_000 }),
				heightPx: fc.integer({ min: 400, max: 1_600 }),
				coveredShare: fc.double({ min: 0, max: 0.5, noNaN: true }),
			})
			.map(({ widthPx, heightPx, coveredShare }) => ({
				widthPx,
				heightPx,
				coveredPx: Math.floor(widthPx * coveredShare),
			}));
		const NEAR_PX = 1e-6;

		it('fits the whole world in the part of the canvas the panel leaves clear', () => {
			fc.assert(
				fc.property(covered, (canvas) => {
					const view = fittedView(WORLD, canvas);
					const from = worldToScreen({ x: WORLD.minX, y: WORLD.minY }, view, WORLD, canvas);
					const to = worldToScreen({ x: WORLD.maxX, y: WORLD.maxY }, view, WORLD, canvas);
					expect(from.x).toBeGreaterThanOrEqual(0);
					expect(from.y).toBeGreaterThanOrEqual(0);
					expect(to.x).toBeLessThanOrEqual(clearOf(canvas).widthPx + NEAR_PX);
					expect(to.y).toBeLessThanOrEqual(canvas.heightPx);
					expect(view.magnification).toBeCloseTo(leastMagnification(WORLD, canvas));
					expect(isFitted(view, WORLD, canvas)).toBe(true);
				}),
			);
		});

		// Regression: the zoom's card lay over the world's corner, where its legend is drawn.
		it('fits a world clear of the zoom’s card', () => {
			fc.assert(
				fc.property(covered, (canvas) => {
					const corner = worldToScreen(
						{ x: WORLD.maxX, y: WORLD.maxY },
						fittedView(WORLD, canvas),
						WORLD,
						canvas,
					);
					const left = canvas.widthPx - ZOOM_CARD_REACH.widthPx;
					const top = canvas.heightPx - ZOOM_CARD_REACH.heightPx;
					expect(corner.x > left + NEAR_PX && corner.y > top + NEAR_PX).toBe(false);
				}),
			);
			// It stands in the middle where the card covers none of it, where the canvas is too small to
			// give the card its room, and before the canvas has a size.
			for (const canvas of [
				{ widthPx: 900, heightPx: 1_400 },
				{ widthPx: 200, heightPx: 90 },
				{ widthPx: 0, heightPx: 0 },
			])
				expect(fittedView(WORLD, canvas)).toEqual(centeredView(WORLD));
		});

		it('opens a world with all of its land in view and its legend clear of the zoom’s card', () => {
			const landShare = fc.double({ min: 0.2, max: 1, noNaN: true });
			fc.assert(
				fc.property(covered, landShare, (canvas, share) => {
					const land = {
						minX: WORLD.minX * share,
						minY: WORLD.minY * share,
						maxX: WORLD.maxX * share,
						maxY: WORLD.maxY * share,
					};
					const view = openingView(land, WORLD, canvas);
					const at = (x: number, y: number) => worldToScreen({ x, y }, view, WORLD, canvas);
					expect(legendCovered(at(WORLD.maxX, WORLD.maxY), canvas)).toBe(false);
					expect(at(land.minX, land.minY).x).toBeGreaterThanOrEqual(-NEAR_PX);
					expect(at(land.minX, land.minY).y).toBeGreaterThanOrEqual(-NEAR_PX);
					expect(at(land.maxX, land.maxY).x).toBeLessThanOrEqual(clearOf(canvas).widthPx + NEAR_PX);
					expect(at(land.maxX, land.maxY).y).toBeLessThanOrEqual(canvas.heightPx + NEAR_PX);
				}),
			);
		});

		it('centers a point in the clear part, and zooming there keeps it in place', () => {
			const inland = fc.record({
				x: fc.double({ min: WORLD.minX / 2, max: WORLD.maxX / 2, noNaN: true }),
				y: fc.double({ min: WORLD.minY / 2, max: WORLD.maxY / 2, noNaN: true }),
			});
			fc.assert(
				fc.property(covered, inland, (canvas, point) => {
					const view = viewAbout(point, 4, WORLD, canvas);
					const middle = clearMiddle(canvas);
					const closer = zoomAt(view, 2, middle, WORLD, canvas);
					for (const each of [view, closer]) {
						const at = worldToScreen(point, each, WORLD, canvas);
						expect(at.x).toBeCloseTo(middle.x, 3);
						expect(at.y).toBeCloseTo(middle.y, 3);
					}
				}),
			);
		});

		it('ignores a panel that covers most of the canvas, as the outline does on a phone', () => {
			const phone = { widthPx: 390, heightPx: 790 };
			expect(clearOf({ ...phone, coveredPx: 300 })).toEqual(phone);
			expect(fittedView(WORLD, { ...phone, coveredPx: 300 })).toEqual(centeredView(WORLD));
		});

		it('keeps a bar over the map clear of the panel', () => {
			const canvas = { widthPx: 1_440, heightPx: 850, coveredPx: 300 };
			expect(centeredAcross(600, 200, 8, canvas)).toBe(500);
			expect(centeredAcross(1_130, 200, 8, canvas)).toBe(1_140 - 200 - 8);
			expect(centeredAcross(20, 200, 8, canvas)).toBe(8);
		});
	});
});
