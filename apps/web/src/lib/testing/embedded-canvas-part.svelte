<!-- The map's canvas as a page holds it (the landing page's, PLAN D136), for a test to draw. -->
<script lang="ts">
	import type { Editor } from '../editor/editor.svelte';
	import MapCanvas from '../editor/map-canvas.svelte';

	let { editor }: { editor: Editor } = $props();
</script>

<MapCanvas {editor} spaceHeld={false} embedded />
