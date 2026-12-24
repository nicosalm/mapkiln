<!--
	A realm's flag as tall as a line of text, beside its name; nothing for one with none, or for what is
	no realm (PLAN D160). Its border lies past the line, so that a line with a flag is no taller than one
	without.
-->
<script lang="ts">
	import type { Editor } from './editor.svelte';
	import FlagPicture from './flag-picture.svelte';

	let { editor, id }: { editor: Editor; id: string | undefined } = $props();

	const SCALE = 0.25;

	const look = $derived(editor.flagOf(id));
</script>

{#if look}
	<FlagPicture
		{look}
		style={editor.sceneStyle}
		scale={SCALE}
		class="border-border-strong -my-0.5 box-content shrink-0 rounded-xs border"
	/>
{/if}
