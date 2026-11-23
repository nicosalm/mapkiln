// Backend-agnostic display list. The engine produces it; Pixi (screen) and SVG (export)
// draw it. Geometry is in world meters; visual sizes are in paper millimeters.

/** A ring or polyline as interleaved x, y pairs in world meters. */
export type Ring = Float64Array;

/** Color roles are resolved to concrete colors by the active style pack and scheme. */
export type ColorRole = 'paper' | 'water' | 'ink' | 'ink-soft' | 'ink-faint';

export type ColorScheme = 'light' | 'dark';

/** Draw order, back to front. */
export const SCENE_LAYERS = ['water', 'land', 'coast', 'overlay'] as const;
export type SceneLayer = (typeof SCENE_LAYERS)[number];

export interface StrokeStyle {
	color: ColorRole;
	widthMm: number;
}

export interface PathItem {
	kind: 'path';
	id: string;
	layer: SceneLayer;
	rings: Ring[];
	closed: boolean;
	stroke?: StrokeStyle;
	fill?: ColorRole;
	/** IDs of the intent records this item was derived from. */
	provenance: string[];
}

export type SceneItem = PathItem;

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

export function layerIndex(layer: SceneLayer): number {
	return SCENE_LAYERS.indexOf(layer);
}

export function sortByLayer(items: readonly SceneItem[]): SceneItem[] {
	return [...items].sort((a, b) => layerIndex(a.layer) - layerIndex(b.layer));
}
