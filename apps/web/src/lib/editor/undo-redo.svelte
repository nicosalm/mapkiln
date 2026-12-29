<!-- What takes a change back and makes it again. -->
<script lang="ts">
	import Redo2Icon from '@lucide/svelte/icons/redo-2';
	import Undo2Icon from '@lucide/svelte/icons/undo-2';
	import type { ToolbarEditor } from './editor-toolbar.svelte';
	import { SHORTCUTS } from './shortcuts';
	import ToolButton from './tool-button.svelte';

	let {
		editor,
		side,
		size,
	}: {
		editor: Pick<ToolbarEditor, 'canUndo' | 'canRedo' | 'undo' | 'redo'>;
		side?: 'right' | 'top';
		size?: 'icon' | 'icon-lg';
	} = $props();
</script>

<ToolButton
	{size}
	{side}
	label="Undo"
	icon={Undo2Icon}
	binding={SHORTCUTS.undo}
	disabledReason={editor.canUndo ? undefined : 'Nothing to undo'}
	onclick={() => editor.undo()}
/>
<ToolButton
	{size}
	{side}
	label="Redo"
	icon={Redo2Icon}
	binding={SHORTCUTS.redo}
	disabledReason={editor.canRedo ? undefined : 'Nothing to redo'}
	onclick={() => editor.redo()}
/>
