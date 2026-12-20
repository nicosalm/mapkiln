// What the landing page offers of the editor (PLAN D94), and the editor's state as it opens
// there, which the page draws its first frame from before the editor itself is read.
import { BRUSH_DEFAULT_PX, WORLD } from '../../editor/config';
import type { ToolbarEditor } from '../../editor/editor-toolbar.svelte';
import type { ToolId } from '../../editor/tools';
import type { ZoomEditor } from '../../editor/zoom-controls.svelte';
import { DEMO_VIEW } from '../../worlds/demo-opening';

/** Where a screen holds the editor: from Tailwind's `sm`, as the page's Start drawing shows. */
export const EDITOR_FITS = '(min-width: 40rem)';

/** The Terrain stage's brushes. Naming, placing, styles, resizing and export are the editor's own. */
export const LANDING_TOOLS: readonly ToolId[] = ['land', 'water', 'relief', 'cover'];

/**
 * The latitudes offered: the tropics, the world's own temperate middle, and the farthest north at
 * which the page's view of the continent still shows snow giving way to green ground, rather
 * than snow over all of it.
 */
export const LANDING_LATITUDES: readonly number[] = [8, 45, 65];
/** The latitude the world opens at: its content pack's own. */
export const OPENING_LATITUDE = 45;
export const LATITUDE_SETTING = 'climate.latitude';

const nothing = () => {};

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
	gridMode: 'off',
	view: DEMO_VIEW,
	bounds: WORLD,
	viewport: { widthPx: 1, heightPx: 1 },
	undo: nothing,
	redo: nothing,
	resizeBrush: nothing,
	cycleGrid: nothing,
	zoomIn: nothing,
	zoomOut: nothing,
	fitWorld: nothing,
};
