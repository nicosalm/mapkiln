<!-- The map's canvas as a part of the editor, for a test to draw inside what every page has round it. -->
<script lang="ts">
	import type { Editor } from '../editor/editor.svelte';
	import MapCanvas from '../editor/map-canvas.svelte';

	let { editor }: { editor: Editor } = $props();
</script>

<MapCanvas {editor} spaceHeld={false} />
