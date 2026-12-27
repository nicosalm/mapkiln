<!-- The Style panel as the editor's page holds it: shown until its close button is pressed, beside the world's details. -->
<script lang="ts">
	import type { Editor } from '../editor/editor.svelte';
	import StylePanel from '../editor/style-panel.svelte';
	import WorldDetails from '../editor/world-details.svelte';

	let { editor }: { editor: Editor } = $props();

	let open = $state(true);
</script>

{#if open}
	<StylePanel {editor} onclose={() => (open = false)} onsubtitle={() => editor.openWorldDetails({ edit: 'subtitle' })} />
{/if}
<WorldDetails {editor} onrename={() => {}} />
