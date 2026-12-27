<!--
	Shown in a blank world, in the place where a tool's options appear. It offers to generate a
	starter continent, and closes at the first stroke. A tool with options takes its place.
-->
<script lang="ts">
	import SproutIcon from '@lucide/svelte/icons/sprout';
	import { Button } from '../components/ui/button/index.js';
	import { FLOAT_CARD } from '../styles/surfaces.js';
	import { START_LABELS } from '../worlds/start-labels';
	import type { Editor } from './editor.svelte';
	import MapTopRow from './map-top-row.svelte';
	import { toolById } from './tools';

	let { editor }: { editor: Editor } = $props();

	const shown = $derived(
		editor.canEdit &&
			editor.stage === 'terrain' &&
			editor.unpainted &&
			editor.toolOptions(toolById(editor.tool)).length === 0,
	);
</script>

{#if shown}
	<MapTopRow viewport={editor.viewport} class="{FLOAT_CARD} flex min-h-10 items-center gap-2 px-3 py-1.5 text-sm whitespace-nowrap" data-slot="empty-world">
		{#if editor.content.starter}
			This world is blank. Start drawing, or
			<Button variant="outline" size="sm" class="-mr-1.5" onclick={() => editor.generateStarter()}><SproutIcon />{START_LABELS.starter}</Button>
		{:else}
			This world is blank. Start drawing.
		{/if}
	</MapTopRow>
{/if}
