// Backend-agnostic display list. The engine produces it; Pixi (screen) and SVG (export)
// draw it. Geometry is in world meters; visual sizes are in paper millimeters.

/** A ring or polyline as interleaved x, y pairs in world meters. */
export type Ring = Float64Array;

/** Color roles are resolved to concrete colors by the active style pack and scheme. */
export type ColorRole = 'paper' | 'water' | 'ink' | 'ink-soft' | 'ink-faint' | 'shade';

export type ColorScheme = 'light' | 'dark';

/**
 * Draw order, back to front. The terrain's shading and outlines lie on the land; everything
 * that stands on it (trees, reeds) shares the one 'marks' layer, ordered by depth within it.
 */
const SCENE_LAYERS = ['water', 'land', 'terrain', 'river', 'marks', 'coast', 'overlay'] as const;
export type SceneLayer = (typeof SCENE_LAYERS)[number];

export interface StrokeStyle {
	color: ColorRole;
	widthMm: number;
}

interface ItemBase {
	id: string;
	layer: SceneLayer;
	/** IDs of the intent records this item was derived from. */
	provenance: string[];
	/**
	 * Content fingerprint: two items with the same id and key draw identically, so a backend
	 * may keep what it drew last time. Absent means "always redraw".
	 */
	key?: string;
}

export interface PathItem extends ItemBase {
	kind: 'path';
	rings: Ring[];
	closed: boolean;
	stroke?: StrokeStyle;
	fill?: ColorRole;
}

/**
 * A smooth tone over a rectangle of the page, such as terrain shading: one color whose
 * coverage varies pixel by pixel. Backends scale it smoothly and draw it only inside `clip`,
 * so its edges follow the vector shapes it shades.
 */
export interface RasterItem extends ItemBase {
	kind: 'raster';
	/** The page rectangle the pixels cover, in world meters; pixel (0, 0) is its north-west. */
	bounds: Bounds;
	width: number;
	height: number;
	/** Coverage per pixel, 0 to 255, row by row from the north. */
	coverage: Uint8Array;
	color: ColorRole;
	/** Opacity of the color at full coverage. */
	opacity: number;
	/** Closed rings (outer positive, holes negative) the tone is confined to. */
	clip: Ring[];
}

/** How a kind of glyph is filled and stroked. */
export interface MarkStyle {
	fill: ColorRole;
	shadeFill: ColorRole;
	stroke: StrokeStyle;
}

/**
 * One glyph, drawn in this order: an optional filled body (hiding whatever was drawn before
 * it), its shaded faces (always within the body), then its lines stroked on top.
 */
export interface Mark {
	/** Index into its item's `styles`. */
	style: number;
	body?: Ring;
	shade?: Ring[];
	lines: Ring[];
}

/** Glyphs drawn strictly in order, each fully before the next, so later marks occlude earlier ones. */
export interface MarksItem extends ItemBase {
	kind: 'marks';
	styles: MarkStyle[];
	marks: Mark[];
}

export type SceneItem = PathItem | MarksItem | RasterItem;

export interface Bounds {
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
}

export interface Scene {
	/** World meters per paper millimeter at the view's design scale. */
	metersPerMm: number;
	/** World bounds the scene covers. */
	extent: Bounds;
	items: SceneItem[];
}

function layerIndex(layer: SceneLayer): number {
	return SCENE_LAYERS.indexOf(layer);
}

/** Stable: items in one layer keep their order. */
export function sortByLayer(items: readonly SceneItem[]): SceneItem[] {
	return [...items].sort((a, b) => layerIndex(a.layer) - layerIndex(b.layer));
}
