// The editor of the landing page's world (PLAN D136), read with the editor itself, never with the
// page. It is kept while the tab is open: going back to the page shows the map as it was left,
// with nothing to work out again. A world kept since, and so started afresh, gets one of its own.
// What an editor derives from its state stops with the effect it was made in, which would be the
// first visit's: it is made in a root of its own, ended with the editor. One whose first map could
// not be drawn is made again, so that coming back tries again.
import { Editor } from '../../editor/editor.svelte';
import { type Engine, workerEngine } from '../../editor/engine-client';
import { demoView, demoWorld } from '../../worlds/demo';

let kept: { editor: Editor; end: () => void } | undefined;

/** The editor as the landing page opens it: on its world, where it was last looked at, with no grid. */
export function demoEditor(engine: Engine = workerEngine()): Editor {
	const world = demoWorld();
	if (kept?.editor.world === world && !kept.editor.undrawn) return kept.editor;
	kept?.editor.destroy();
	kept?.end();
	let editor!: Editor;
	const end = $effect.root(() => {
		editor = new Editor(world, engine, undefined, { lookedAt: demoView() });
	});
	// The page offers no grid, whatever this browser last chose in the editor.
	editor.gridShown = false;
	kept = { editor, end };
	return editor;
}
