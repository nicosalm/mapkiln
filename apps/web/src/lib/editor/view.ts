import type { Bounds } from '@map/scene';
import { FIT_FILL, MAX_MAGNIFICATION, MIN_MAGNIFICATION } from './config';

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

export function clampMagnification(magnification: number): number {
	return Math.min(MAX_MAGNIFICATION, Math.max(MIN_MAGNIFICATION, magnification));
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
	const magnification =
		view.magnification * (fitPixelsPerMeter(before, viewport) / fitPixelsPerMeter(after, viewport));
	// A view that showed more than the whole of the new world shows it whole.
	if (magnification < MIN_MAGNIFICATION) return centeredView(after, MIN_MAGNIFICATION);
	return clampToBounds({ ...view, magnification: clampMagnification(magnification) }, after);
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
	const magnification = clampMagnification(view.magnification * factor);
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
