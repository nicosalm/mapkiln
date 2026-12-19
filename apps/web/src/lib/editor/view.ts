import type { Bounds } from '@map/scene';
import { FIT_FILL, MAX_MAGNIFICATION, MIN_MAGNIFICATION, WORLD } from './config';

export interface View {
	centerX: number;
	centerY: number;
	magnification: number;
}

export interface Viewport {
	widthPx: number;
	heightPx: number;
}

export interface Point {
	x: number;
	y: number;
}

export function centeredView(bounds: Bounds, magnification = 1): View {
	return {
		centerX: (bounds.minX + bounds.maxX) / 2,
		centerY: (bounds.minY + bounds.maxY) / 2,
		magnification,
	};
}

/** The view that shows all of a part of the world, as close as the canvas allows. */
export function viewOf(part: Bounds, world: Bounds, viewport: Viewport): View {
	return clampToBounds(
		{
			...centeredView(part),
			magnification: clampMagnification(
				fitPixelsPerMeter(part, viewport) / fitPixelsPerMeter(world, viewport),
				world,
				viewport,
			),
		},
		world,
	);
}

export function fitPixelsPerMeter(bounds: Bounds, viewport: Viewport): number {
	const width = bounds.maxX - bounds.minX;
	const height = bounds.maxY - bounds.minY;
	return Math.min((viewport.widthPx * FIT_FILL) / width, (viewport.heightPx * FIT_FILL) / height);
}

export function pixelsPerMeter(view: View, bounds: Bounds, viewport: Viewport): number {
	return fitPixelsPerMeter(bounds, viewport) * view.magnification;
}

export function screenToWorld(
	screen: Point,
	view: View,
	bounds: Bounds,
	viewport: Viewport,
): Point {
	const ppm = pixelsPerMeter(view, bounds, viewport);
	return {
		x: view.centerX + (screen.x - viewport.widthPx / 2) / ppm,
		y: view.centerY + (screen.y - viewport.heightPx / 2) / ppm,
	};
}

export function worldToScreen(world: Point, view: View, bounds: Bounds, viewport: Viewport): Point {
	const ppm = pixelsPerMeter(view, bounds, viewport);
	return {
		x: viewport.widthPx / 2 + (world.x - view.centerX) * ppm,
		y: viewport.heightPx / 2 + (world.y - view.centerY) * ppm,
	};
}

/** Where a canvas is not laid out yet, sizes are compared on a square of one pixel. */
const UNIT_VIEWPORT: Viewport = { widthPx: 1, heightPx: 1 };
const laidOut = (viewport: Viewport) =>
	viewport.widthPx > 0 && viewport.heightPx > 0 ? viewport : UNIT_VIEWPORT;

/**
 * The closest a view of this world may come, as a magnification of its fit: the scale the
 * greatest magnification gives a world of the size a new one has, so a world resized larger or
 * smaller zooms in exactly as far (PLAN D133).
 */
export function mostMagnification(bounds: Bounds, viewport: Viewport): number {
	const port = laidOut(viewport);
	const kept = fitPixelsPerMeter(WORLD, port) / fitPixelsPerMeter(bounds, port);
	return Math.max(MIN_MAGNIFICATION, MAX_MAGNIFICATION * kept);
}

export function clampMagnification(
	magnification: number,
	bounds: Bounds,
	viewport: Viewport,
): number {
	return Math.min(mostMagnification(bounds, viewport), Math.max(MIN_MAGNIFICATION, magnification));
}

/** Keeps the view centered inside the world, so panning stops at its edge. */
export function clampToBounds(view: View, bounds: Bounds): View {
	return {
		...view,
		centerX: Math.min(bounds.maxX, Math.max(bounds.minX, view.centerX)),
		centerY: Math.min(bounds.maxY, Math.max(bounds.minY, view.centerY)),
	};
}

/**
 * The view as it was over a world whose edges moved: the same ground at the same scale, as far
 * as the new edges let it be. Magnification counts from the fit of the world's edges, so it is
 * worked out again.
 */
export function viewAcross(view: View, before: Bounds, after: Bounds, viewport: Viewport): View {
	const port = laidOut(viewport);
	const magnification =
		view.magnification * (fitPixelsPerMeter(before, port) / fitPixelsPerMeter(after, port));
	// A view that showed more than the whole of the new world shows it whole.
	if (magnification < MIN_MAGNIFICATION) return centeredView(after, MIN_MAGNIFICATION);
	return clampToBounds(
		{ ...view, magnification: clampMagnification(magnification, after, viewport) },
		after,
	);
}

export function contains(bounds: Bounds, point: Point): boolean {
	return (
		point.x >= bounds.minX &&
		point.x <= bounds.maxX &&
		point.y >= bounds.minY &&
		point.y <= bounds.maxY
	);
}

/** Zooms by `factor`, keeping the world point under `screen` fixed. */
export function zoomAt(
	view: View,
	factor: number,
	screen: Point,
	bounds: Bounds,
	viewport: Viewport,
): View {
	const anchor = screenToWorld(screen, view, bounds, viewport);
	const magnification = clampMagnification(view.magnification * factor, bounds, viewport);
	const ppm = fitPixelsPerMeter(bounds, viewport) * magnification;
	return clampToBounds(
		{
			magnification,
			centerX: anchor.x - (screen.x - viewport.widthPx / 2) / ppm,
			centerY: anchor.y - (screen.y - viewport.heightPx / 2) / ppm,
		},
		bounds,
	);
}

export function panBy(
	view: View,
	dxPx: number,
	dyPx: number,
	bounds: Bounds,
	viewport: Viewport,
): View {
	const ppm = pixelsPerMeter(view, bounds, viewport);
	return clampToBounds(
		{ ...view, centerX: view.centerX - dxPx / ppm, centerY: view.centerY - dyPx / ppm },
		bounds,
	);
}
