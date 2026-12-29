<!--
	The controls over the landing page's editor (PLAN D136), the same at rest as at work: its tools
	down the left, its latitudes at the top right, and along the foot the brush's size, what takes a
	change back, and the zoom. The foot takes what the editor stands under its tools, since the
	frame is as little as 360 px tall. Nothing here moves as a tool is chosen.
-->
<script lang="ts">
	import BrushSize from '#lib/editor/brush-size.svelte';
	import EditorToolbar, { type ToolbarEditor } from '#lib/editor/editor-toolbar.svelte';
	import UndoRedo from '#lib/editor/undo-redo.svelte';
	import ZoomControls, { type ZoomEditor } from '#lib/editor/zoom-controls.svelte';
	import { FLOAT_CARD } from '#lib/styles/surfaces.js';
	import { LANDING_TOOLS } from './landing-editor.js';
	import LatitudeChoice from './latitude-choice.svelte';

	let {
		editor,
		latitude,
		onlatitude,
		sidePx = $bindable(0),
	}: {
		editor: ToolbarEditor & ZoomEditor;
		latitude: number | undefined;
		onlatitude: (degrees: number) => void;
		/** How wide the card at the right is drawn. */
		sidePx?: number;
	} = $props();
</script>

<EditorToolbar {editor} only={LANDING_TOOLS} />
<LatitudeChoice {latitude} onchoose={onlatitude} bind:widthPx={sidePx} />
<div class="pointer-events-none absolute right-3 bottom-3 flex gap-2" data-slot="landing-foot">
	<BrushSize {editor} row />
	<div class="{FLOAT_CARD} pointer-events-auto flex items-center gap-0.5 p-1">
		<UndoRedo {editor} side="top" />
	</div>
	<ZoomControls {editor} grid={false} class="pointer-events-auto" />
</div>
