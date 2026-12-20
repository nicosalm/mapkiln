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
/**
 * A world opens no farther out than this many screen pixels to a paper millimeter, so its largest
 * names read where it opens: a land's or a realm's capitals stand some 3.3 mm at most, and a name
 * is drawn whole from 5 px (`LABEL_LEGIBILITY`). A laptop opens closer anyway; a phone opens on the
 * middle of the land, which it could show whole only with every name too small to draw (PLAN D94).
 */
export const LEAST_OPENING_PX_PER_MM = 1.5;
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
/**
 * A click that would step under what is selected waits this long first: a double click takes
 * no longer, and one that comes renames what it is on, so the step is never seen.
 */
export const DOUBLE_CLICK_MS = 500;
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
 * `GRID_FULL_PX`. The scale bar spans the finest full-strength level. Dots start later than
 * lines: a dense field of dots reads as noise sooner than faint lines do.
 */
export const GRID_FADE_START_PX = 10;
export const GRID_DOT_FADE_START_PX = 16;
export const GRID_FULL_PX = 40;
export const GRID_LINE_WIDTH_PX = 1;
export const GRID_DOT_RADIUS_PX = 1.25;
/**
 * Faint, so the grid stays behind the map. The lines are in the theme's strongest tone (dark
 * on a light theme, light on a dark one), which holds against any map color: a middling gray
 * vanished on colored land and on the sea's bands.
 */
export const GRID_LINE_ALPHA = 0.2;
/** Dots cover far fewer pixels than lines, so they are drawn stronger to be seen at all. */
export const GRID_DOT_ALPHA = 0.4;

/** A settlement or a site put within this far, on screen, of a river or a shore stands on it. */
export const POINT_SNAP_REACH_PX = 14;
/** A mark is pointed at from at least this far off its middle, on screen, however small it is drawn. */
export const POINT_HIT_MIN_PX = 9;
/** The ring that shows a mark is selected or pointed at stands this far outside it, on screen. */
export const POINT_OUTLINE_GAP_PX = 4;
/** That ring is drawn through this many points. */
export const POINT_OUTLINE_SIDES = 48;
/** A mark's name field, and what the pointer says of it, stand this far beside it on screen. */
export const POINT_TAG_GAP_PX = 6;
/** The bar over a selected name stands this far above its label on screen, or below it where there is no room above. */
export const NAME_BAR_GAP_PX = 8;
/** How strongly a mark not yet on the map shows. */
export const GHOST_MARK_ALPHA = 0.55;
/** A name the map has no room for shows, where it would stand put by hand, as a mark not yet on it does. */
export const GHOST_NAME_ALPHA = GHOST_MARK_ALPHA;
/** The ring round a mark that would stand on a river or a shore: this far outside it, this wide. */
export const SNAP_RING_GAP_PX = 5;
export const SNAP_RING_WIDTH_PX = 1.5;

/**
 * The brush that draws routes opens this wide. Its band is room for a way to be found in, not
 * ground to be painted, so it is wider than a brush that paints and keeps a size of its own:
 * a fine brush taken up for a coast would otherwise leave a road no room to go round a hill.
 */
export const ROUTE_BRUSH_DEFAULT_PX = 72;
/** The ring that shows where a route would join another is this far across, on screen. */
export const ROUTE_JOIN_RING_PX = 5;
/** A route's stroke is kept to within this far, on screen, of the line the brush took. */
export const ROUTE_STROKE_WITHIN_PX = 1;
/** A stroke whose ends come to lie nearer each other than this, on screen, draws no route. */
export const ROUTE_MIN_PX = 8;
