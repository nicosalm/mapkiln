// What the landing page offers of the editor (PLAN D94), and the editor's state as it opens
// there, which the page draws its first frame from before the editor itself is read.
import { BRUSH_DEFAULT_PX, WORLD } from '../../editor/config';
import type { ToolbarEditor } from '../../editor/editor-toolbar.svelte';
import type { ToolId } from '../../editor/tools';
import type { ZoomEditor } from '../../editor/zoom-controls.svelte';
import { DEMO_VIEW } from '../../worlds/demo-opening';

/** Where a screen holds the editor: from Tailwind's `sm`, as the page's Start drawing shows. */
export const EDITOR_FITS = '(min-width: 40rem)';

/**
 * What the page says a person does: shape the land, settle it, lay roads and divide it into realms.
 * Selecting, areas, pieces, Details, styles, resizing and export are the editor's own.
 */
export const LANDING_TOOLS: readonly ToolId[] = [
	'land',
	'water',
	'relief',
	'cover',
	'point',
	'route',
	'polity',
];

/**
 * The latitudes offered, north first as a map has it: the farthest north at which the page's view
 * of the island still shows snow giving way to green ground, rather than snow over all of it,
 * the world's own temperate middle, and the tropics.
 */
export const LANDING_LATITUDES: readonly number[] = [65, 45, 8];

/** A latitude as a map writes it, north or south of the equator: `45°N`, `12°S`. */
export function latitudeName(degrees: number): string {
	return degrees < 0 ? `${-degrees}°S` : `${degrees}°N`;
}
/** The latitude the world opens at: its content pack's own. */
export const OPENING_LATITUDE = 45;
export const LATITUDE_SETTING = 'climate.latitude';

const nothing = () => {};

/** Why the editor could not be opened: a part of it did not load, or this browser draws no maps. */
export type OpeningFailure = 'unloaded' | 'undrawable';

/**
 * The editor as it opens on the landing page's world, nothing painted yet: what its toolbar and
 * its zoom show in the page's first frame. Pressed meanwhile, they do nothing.
 */
export const OPENING_EDITOR: ToolbarEditor & ZoomEditor = {
	stage: 'terrain',
	tool: 'land',
	canEdit: true,
	canUndo: false,
	canRedo: false,
	brush: { paintPx: BRUSH_DEFAULT_PX },
	canGrowBrush: true,
	canShrinkBrush: true,
	gridShown: false,
	view: DEMO_VIEW,
	bounds: WORLD,
	viewport: { widthPx: 1, heightPx: 1 },
	undo: nothing,
	redo: nothing,
	resizeBrush: nothing,
	toggleGrid: nothing,
	zoomIn: nothing,
	zoomOut: nothing,
	fitWorld: nothing,
};
