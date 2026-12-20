import { describe, expect, it } from 'vitest';
import { immediateEngine } from '../../testing/test-world';
import { demoEditor } from './demo-editor';
import { OPENING_EDITOR } from './landing-editor';

/** The frame's size on a laptop's window, where the page's still was rendered. */
const FRAME = { widthPx: 685, heightPx: 428 };

describe('the landing page’s editor at rest', () => {
	// The page draws its first frame from it: anything it says that the editor does not would
	// change before the visitor's eyes once the editor is read.
	it('shows what the editor shows as it opens on the landing page’s world', () => {
		localStorage.setItem('mapkiln:grid', 'lines');
		const editor = demoEditor(immediateEngine);
		editor.resize(FRAME);
		const shown = (state: typeof OPENING_EDITOR) => ({
			stage: state.stage,
			tool: state.tool,
			canEdit: state.canEdit,
			canUndo: state.canUndo,
			canRedo: state.canRedo,
			paintPx: state.brush.paintPx,
			canGrowBrush: state.canGrowBrush,
			canShrinkBrush: state.canShrinkBrush,
			gridMode: state.gridMode,
			magnification: state.view.magnification,
		});
		expect(shown(OPENING_EDITOR)).toEqual(shown(editor));
		localStorage.removeItem('mapkiln:grid');
	});
});
