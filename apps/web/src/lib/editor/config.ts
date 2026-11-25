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
export const ZOOM_STEP = 1.5;
/** Pinch and wheel deltas are converted to zoom factors with this sensitivity. */
export const WHEEL_ZOOM_SENSITIVITY = 0.004;
/** Wheel deltas at least this large with no horizontal part come from a mouse wheel, not a trackpad. */
export const MOUSE_WHEEL_MIN_DELTA = 50;

export const BRUSH_MIN_PX = 4;
export const BRUSH_MAX_PX = 160;
export const BRUSH_DEFAULT_PX = 36;
export const BRUSH_STEP = 1.2;

/**
 * A stroke's precision follows the brush: the coastline may wander this fraction of the brush
 * width from the painted edge, so a fine brush paints fine, faithful detail.
 */
export const CORRIDOR_OF_BRUSH = 0.3;
/** Broad brushes block out land; their coasts wander at most this far on screen. */
export const CORRIDOR_MAX_PX = 24;
/**
 * A stroke that ends within this many brush widths of where it began is a drawn outline and
 * gets filled. Tied to the brush, so a fine open curve is never mistaken for a closed one...
 */
export const CLOSE_OUTLINE_OF_BRUSH = 1.25;
/** ...but never tighter than a hand can aim. */
export const CLOSE_OUTLINE_MIN_PX = 12;
export const MOUSE_PRESSURE = 0.5;
export const DEFAULT_ROUGHNESS = 1;

/** A pointer this near a river's water is on it. */
export const POINT_REACH_PX = 6;
/** The outline of what is pointed at comes with its points about this far apart on screen. */
export const OUTLINE_STEP_PX = 2;
/** A press that travels less than this is a click, not a drag. */
export const CLICK_SLOP_PX = 4;
/** The keyboard's pointer moves this far a key press, and this far with Shift held. */
export const KEY_POINTER_STEP_PX = 16;
export const KEY_POINTER_LEAP_PX = 96;
/** A name brought into view is shown at least this far inside the canvas. */
export const REVEAL_MARGIN_PX = 96;

/**
 * The engine stores the paint fold and the scene this long after the last edit, so a burst of
 * strokes writes once.
 */
export const SNAPSHOT_SAVE_DELAY_MS = 2_000;

/**
 * Grid lines fade in once a level is this far apart on screen, and are at full strength from
 * `GRID_FULL_PX`. The scale bar spans the finest full-strength level.
 */
export const GRID_FADE_START_PX = 10;
export const GRID_FULL_PX = 40;
export const GRID_LINE_WIDTH_PX = 1;
/**
 * Faint, so the grid stays behind the map. The lines are in the theme's strongest tone (dark
 * on a light theme, light on a dark one), which holds against any map color: a middling gray
 * vanished on colored land and on the sea's bands.
 */
export const GRID_LINE_ALPHA = 0.2;
