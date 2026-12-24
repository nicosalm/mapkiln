<!-- The Style panel as the editor's page holds it: shown until its close button is pressed, beside the world's details. -->
<script lang="ts">
	import type { Editor } from '../editor/editor.svelte';
	import StylePanel from '../editor/style-panel.svelte';
	import WorldDetailsDialog, { type WorldField } from '../editor/world-details-dialog.svelte';

	let { editor }: { editor: Editor } = $props();

	let open = $state(true);
	let field = $state<WorldField>();
</script>

{#if open}<StylePanel {editor} onclose={() => (open = false)} onsubtitle={() => (field = 'subtitle')} />{/if}
<WorldDetailsDialog
	bind:at={field}
	name="Hollin"
	subtitle={editor.subtitle}
	onrename={() => {}}
	onsubtitle={(subtitle) => editor.setSubtitle(subtitle)}
/>
