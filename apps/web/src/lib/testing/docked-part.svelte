<!-- The map's canvas with the Style panel docked over it, laid out as the editor's page does on a laptop. -->
<script lang="ts">
	import type { Editor } from '../editor/editor.svelte';
	import CanvasPart from './canvas-part.svelte';
	import StylePanelPart from './style-panel-part.svelte';

	let { editor }: { editor: Editor } = $props();
</script>

<div class="relative h-[720px] w-[1280px]">
	<StylePanelPart {editor} />
	<CanvasPart {editor} />
</div>
