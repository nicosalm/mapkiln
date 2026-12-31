import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { immediateEngine } from '../../testing/test-world';
import { keepDemoWorld } from '../../worlds/demo';
import { demoEditor } from './demo-editor.svelte';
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
			gridShown: state.gridShown,
			magnification: state.view.magnification,
		});
		expect(shown(OPENING_EDITOR)).toEqual(shown(editor));
		localStorage.removeItem('mapkiln:grid');
	});
});

describe('the landing page’s world', () => {
	// Regression: a river's name had lost its river, and whoever took the world to the editor met it as unplaced.
	it('has a place on the map for everything it names', async () => {
		const editor = demoEditor(immediateEngine);
		await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
		expect(editor.entities.length).toBeGreaterThan(0);
		expect(editor.unplaced.map(({ name }) => name)).toEqual([]);
	});
});

describe('the landing page’s editor on a second visit', () => {
	/** The editor as the page opens it on a visit, in a component of its own that goes when the page is left. */
	function visit(engine = immediateEngine) {
		let editor: ReturnType<typeof demoEditor> | undefined;
		const leave = $effect.root(() => {
			editor = demoEditor(engine);
		});
		if (!editor) throw new Error('the page has no editor');
		return { editor, leave };
	}

	// Regression: everything the editor works out from its state stood still once the page had been
	// left. Paint on a second visit, and Undo still said there was nothing to undo.
	it('goes on working when the page is left and visited again', () => {
		const first = visit();
		expect(first.editor.canUndo).toBe(false);
		first.leave();
		const { editor, leave } = visit();
		onTestFinished(leave);
		expect(editor).toBe(first.editor);
		editor.paint(
			{ layer: 'surface', value: 'land' },
			[Float64Array.from([0, 0, 90_000, 0, 90_000, 90_000])],
			20_000,
		);
		expect(editor.canUndo).toBe(true);
		editor.undo();
		expect(editor.canUndo).toBe(false);
	});

	it('tries again where the first visit could draw no map', async () => {
		const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
		onTestFinished(() => quiet.mockRestore());
		// The world of the visits before is drawn: this one starts as the page does in a new tab.
		await keepDemoWorld();
		const first = visit(
			Object.assign(Object.create(immediateEngine), {
				derive: () => Promise.reject(new Error('The engine did not start')),
			}),
		);
		await expect.poll(() => first.editor.undrawn).toBe(true);
		first.leave();
		const { editor, leave } = visit();
		onTestFinished(leave);
		await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
		expect(editor.undrawn).toBe(false);
	});
});
