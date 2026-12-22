<!-- The Style panel as the editor's page holds it: shown until its close button is pressed. -->
<script lang="ts">
	import type { Editor } from '../editor/editor.svelte';
	import StylePanel from '../editor/style-panel.svelte';

	let { editor }: { editor: Editor } = $props();

	let open = $state(true);
</script>

{#if open}<StylePanel {editor} onclose={() => (open = false)} />{/if}
