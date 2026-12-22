<!--
	Changes a selected road into a trail, or a trail into a road, from the bar over it: a named
	road's bar and an unnamed one's alike. It says what the road becomes.
-->
<script lang="ts">
	import ArrowLeftRightIcon from '@lucide/svelte/icons/arrow-left-right';
	import type { Editor } from './editor.svelte';
	import { SHORTCUTS } from './shortcuts';
	import ToolButton from './tool-button.svelte';

	let { editor, routeId }: { editor: Editor; routeId: string } = $props();

	const other = $derived(editor.otherRouteClass(routeId));
</script>

{#if other}
	<ToolButton
		label={`Change to ${other.noun}`}
		icon={ArrowLeftRightIcon}
		binding={SHORTCUTS.routeClass}
		side="top"
		onclick={() => editor.changeRouteClass(routeId)}
	/>
{/if}
