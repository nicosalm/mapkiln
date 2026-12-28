import type { Bounds } from '@map/scene';
import {
	FIT_FILL,
	HOME_MAGNIFICATION,
	HOME_PIXELS_PER_MM,
	MAX_MAGNIFICATION,
	METERS_PER_MM,
	MIN_MAGNIFICATION,
	WORLD,
	ZOOM_CARD_REACH,
} from './config';

export interface View {
	centerX: number;
	centerY: number;
	magnification: number;
}

export interface Viewport {
	widthPx: number;
	heightPx: number;
	/** How much of the canvas an open panel covers, measured from the canvas's right edge. */
	coveredPx?: number;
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

/**
 * A panel or a card that leaves less than this share of the canvas clear is ignored. On a phone the
 * outline covers most of the map, and nothing useful fits beside it.
 */
const LEAST_CLEAR_SHARE = 0.5;

/** The part of the canvas beside an open panel, which is where the map is fitted and centered. */
export function clearOf({ widthPx, heightPx, coveredPx = 0 }: Viewport): Viewport {
	const clearPx = widthPx - coveredPx;
	return { widthPx: clearPx < widthPx * LEAST_CLEAR_SHARE ? widthPx : clearPx, heightPx };
}

/**
 * Whether the zoom's card covers the legend a world has at its corner: with the corner under the
 * card, or past the canvas's edge by less than the card reaches in from it.
 */
export function legendCovered(corner: Point, { widthPx, heightPx }: Viewport): boolean {
	return (
		Math.abs(corner.x - widthPx) < ZOOM_CARD_REACH.widthPx &&
		Math.abs(corner.y - heightPx) < ZOOM_CARD_REACH.heightPx
	);
}

/**
 * The part of the canvas a whole world is fitted in: beside an open panel, and above the zoom's card
 * where that would cover the world's corner, which is where its legend is drawn.
 */
function clearToFit(world: Bounds, viewport: Viewport): Viewport {
	const clear = clearOf(viewport);
	const ppm = fitPixelsPerMeter(world, clear);
	const corner = {
		x: (clear.widthPx + (world.maxX - world.minX) * ppm) / 2,
		y: (clear.heightPx + (world.maxY - world.minY) * ppm) / 2,
	};
	const covered = legendCovered(corner, viewport);
	const heightPx = clear.heightPx - ZOOM_CARD_REACH.heightPx;
	return covered && heightPx >= clear.heightPx * LEAST_CLEAR_SHARE ? { ...clear, heightPx } : clear;
}

/** The middle of the clear part of the canvas, in pixels. */
export function clearMiddle(viewport: Viewport): Point {
	const { widthPx, heightPx } = clearOf(viewport);
	return { x: widthPx / 2, y: heightPx / 2 };
}

/**
 * Where something this wide begins, in pixels, to be centered on `x` and still lie wholly on the
 * clear part of the canvas, at least `gapPx` from its sides.
 */
export function centeredAcross(
	x: number,
	widthPx: number,
	gapPx: number,
	viewport: Viewport,
): number {
	const last = clearOf(viewport).widthPx - widthPx - gapPx;
	return Math.min(Math.max(x - widthPx / 2, gapPx), last);
}

/** The view that puts a point of the page in the middle of the clear part of the canvas. */
export function viewAbout(
	page: Point,
	magnification: number,
	world: Bounds,
	viewport: Viewport,
): View {
	const middle = clearMiddle(viewport);
	const ppm = fitPixelsPerMeter(world, viewport) * magnification;
	return clampToBounds(
		{
			magnification,
			centerX: page.x + (viewport.widthPx / 2 - middle.x) / ppm,
			centerY: page.y + (viewport.heightPx / 2 - middle.y) / ppm,
		},
		world,
	);
}

/** The view that shows all of a part of the world, as large as fits in the clear part of the canvas. */
export function viewOf(part: Bounds, world: Bounds, viewport: Viewport): View {
	const { centerX, centerY } = centeredView(part);
	const magnification = clampMagnification(
		fitPixelsPerMeter(part, clearOf(viewport)) / fitPixelsPerMeter(world, viewport),
		world,
		viewport,
	);
	return viewAbout({ x: centerX, y: centerY }, magnification, world, viewport);
}

/** The view that shows a whole world. */
export function fittedView(world: Bounds, viewport: Viewport): View {
	const port = laidOut(viewport);
	const area = clearToFit(world, port);
	const ppm = fitPixelsPerMeter(world, area);
	const { centerX, centerY } = centeredView(world);
	return clampToBounds(
		{
			magnification: ppm / fitPixelsPerMeter(world, port),
			centerX: centerX + (port.widthPx - area.widthPx) / 2 / ppm,
			centerY: centerY + (port.heightPx - area.heightPx) / 2 / ppm,
		},
		world,
	);
}

/**
 * The view a world opens in, on its land: as large as fits, or the whole world where that would
 * leave its legend under the zoom's card (PLAN D157).
 */
export function openingView(land: Bounds, world: Bounds, viewport: Viewport): View {
	const view = viewOf(land, world, viewport);
	const corner = worldToScreen({ x: world.maxX, y: world.maxY }, view, world, viewport);
	return legendCovered(corner, viewport) ? fittedView(world, viewport) : view;
}

/** Two views this close, as a share of the magnification or of the world's width, look the same. */
const SAME_VIEW_SHARE = 1e-6;

/** Whether a view shows the whole world as Fit world does. */
export function isFitted(view: View, world: Bounds, viewport: Viewport): boolean {
	const fitted = fittedView(world, viewport);
	const nearM = (world.maxX - world.minX) * SAME_VIEW_SHARE;
	return (
		Math.abs(view.magnification / fitted.magnification - 1) < SAME_VIEW_SHARE &&
		Math.abs(view.centerX - fitted.centerX) < nearM &&
		Math.abs(view.centerY - fitted.centerY) < nearM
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

/**
 * The farthest a view may zoom out: until the whole world fits in the clear part of the canvas.
 * Where nothing covers it this is `MIN_MAGNIFICATION`.
 */
export function leastMagnification(bounds: Bounds, viewport: Viewport): number {
	const port = laidOut(viewport);
	return (
		MIN_MAGNIFICATION *
		(fitPixelsPerMeter(bounds, clearToFit(bounds, port)) / fitPixelsPerMeter(bounds, port))
	);
}

export function clampMagnification(
	magnification: number,
	bounds: Bounds,
	viewport: Viewport,
): number {
	return Math.min(
		mostMagnification(bounds, viewport),
		Math.max(leastMagnification(bounds, viewport), magnification),
	);
}

/** How close a blank world opens: close enough to read a village's name, on a canvas of any size. */
export function homeMagnification(bounds: Bounds, viewport: Viewport): number {
	const readable = HOME_PIXELS_PER_MM / METERS_PER_MM / fitPixelsPerMeter(bounds, viewport);
	return clampMagnification(Math.max(HOME_MAGNIFICATION, readable), bounds, viewport);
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
	if (magnification < leastMagnification(after, port)) return fittedView(after, port);
	return clampToBounds(
		{ ...view, magnification: clampMagnification(magnification, after, viewport) },
		after,
	);
}

/** A point as the bounds of nothing else. */
export const boundsAt = ({ x, y }: Point): Bounds => ({ minX: x, minY: y, maxX: x, maxY: y });

/** The bounds of every point of some rings or lines. Nothing for none. */
export function boundsRound(rings: readonly ArrayLike<number>[]): Bounds | undefined {
	let bounds: Bounds | undefined;
	for (const ring of rings) {
		for (let i = 0; i + 1 < ring.length; i += 2) {
			const [x, y] = [ring[i] as number, ring[i + 1] as number];
			bounds ??= boundsAt({ x, y });
			bounds.minX = Math.min(bounds.minX, x);
			bounds.maxX = Math.max(bounds.maxX, x);
			bounds.minY = Math.min(bounds.minY, y);
			bounds.maxY = Math.max(bounds.maxY, y);
		}
	}
	return bounds;
}

/** The part of some bounds that lies within others. Where none does, the bounds as they are. */
export function withinBounds(bounds: Bounds, within: Bounds): Bounds {
	const part = {
		minX: Math.max(bounds.minX, within.minX),
		minY: Math.max(bounds.minY, within.minY),
		maxX: Math.min(bounds.maxX, within.maxX),
		maxY: Math.min(bounds.maxY, within.maxY),
	};
	return part.minX < part.maxX && part.minY < part.maxY ? part : bounds;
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
