// Where the canvas draws a name set on the map, for tests that point at it as a person would.
import { GLYPH_STRIDE, type LabelItem } from '@map/scene';
import type { FaceId } from '@map/text';
import type { Editor } from '../editor/editor.svelte';
import { type Point, worldToScreen } from '../editor/view';

const HALF = 0.5;

/** The label the map shows for a name at the view's magnification, by its entity's id. */
export function labelOf(editor: Editor, id: string): LabelItem | undefined {
	return editor.shownLabels.find(({ provenance }) => provenance[0] === id);
}

/**
 * The middle of one glyph's ink of a name's label, in the canvas's own pixels: a point on the
 * label itself, where a widely spaced name's middle may fall between two letters.
 */
export function onGlyph(editor: Editor, id: string, index = 0): Point {
	const label = labelOf(editor, id);
	const face = label && editor.faces?.get(label.face as FaceId);
	if (!label || !face) throw new Error(`${id} has no label`);
	const at = index * GLYPH_STRIDE;
	const scale = label.emM / face.unitsPerEm;
	const ink = face.box(label.glyphs[at] ?? 0);
	const along = (ink.minX + ink.maxX) * HALF * scale;
	const down = -(ink.minY + ink.maxY) * HALF * scale;
	const ux = label.glyphs[at + 3] ?? 1;
	const uy = label.glyphs[at + 4] ?? 0;
	const liftPerM = editor.scene?.terrain.liftPerM ?? 0;
	const page = {
		x: label.x + (label.glyphs[at + 1] ?? 0) + along * ux - down * uy,
		y: label.y - label.heightM * liftPerM + (label.glyphs[at + 2] ?? 0) + along * uy + down * ux,
	};
	return worldToScreen(page, editor.view, editor.bounds, editor.viewport);
}

/** Where a name's label is drawn about, in the canvas's own pixels: the middle of the line it runs along. */
export function labelAnchor(editor: Editor, id: string): Point {
	const label = labelOf(editor, id);
	if (!label) throw new Error(`${id} has no label`);
	const liftPerM = editor.scene?.terrain.liftPerM ?? 0;
	const page = { x: label.x, y: label.y - label.heightM * liftPerM };
	return worldToScreen(page, editor.view, editor.bounds, editor.viewport);
}
