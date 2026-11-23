import type { WorldFrame } from '@map/engine';
import type { Bounds } from '@map/scene';

/** Design scale of the M0 map: 1 : 10,000,000 (detail level, not a visible sheet). */
export const METERS_PER_MM = 10_000;

/** The world is bounded (2:1, centered on the origin) even though the canvas shows no border. */
export const WORLD_WIDTH_M = 8_000_000;
export const WORLD_HEIGHT_M = 4_000_000;
export const WORLD_FRAME: WorldFrame = { quantumM: 10, seed: 7 };

export const WORLD: Bounds = {
	minX: -WORLD_WIDTH_M / 2,
	minY: -WORLD_HEIGHT_M / 2,
	maxX: WORLD_WIDTH_M / 2,
	maxY: WORLD_HEIGHT_M / 2,
};

/** 100% magnification fits the whole world, with this fraction of the canvas used. */
export const FIT_FILL = 0.95;
/** The editor opens zoomed in on the middle of the world. */
export const HOME_MAGNIFICATION = 2;
export const MIN_MAGNIFICATION = 1;
export const MAX_MAGNIFICATION = 16;
export const ZOOM_STEP = 1.25;
/** Pinch and wheel deltas are converted to zoom factors with this sensitivity. */
export const WHEEL_ZOOM_SENSITIVITY = 0.0015;
/** Wheel deltas at least this large with no horizontal part come from a mouse wheel, not a trackpad. */
export const MOUSE_WHEEL_MIN_DELTA = 50;

export const BRUSH_MIN_PX = 4;
export const BRUSH_MAX_PX = 160;
export const BRUSH_DEFAULT_PX = 36;
export const BRUSH_STEP = 1.2;

/** On-screen tolerance of a stroke: it sets the corridor the coastline may wander within. */
export const CORRIDOR_PX = 24;
/** A stroke ending this close to its start is a drawn outline and gets filled. */
export const CLOSE_OUTLINE_PX = 28;
export const MOUSE_PRESSURE = 0.5;
export const DEFAULT_ROUGHNESS = 1;
