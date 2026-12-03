<!--
	A named thing's description as it reads: its words, and each named thing it mentions by the
	name that thing bears now. A thing mentioned and gone since stands by the name it bore as it
	went, dimmed. Where mentions can be followed, each thing still there is a link to it.
-->
<script lang="ts">
	import type { DescriptionPart } from '@map/doc';
	import type { Editor } from './editor.svelte';

	let {
		editor,
		parts,
		onmention,
	}: {
		editor: Editor;
		parts: readonly DescriptionPart[];
		/** Follows a mention to the thing it names, given that thing's id. */
		onmention?: (id: string) => void;
	} = $props();

	/** A mention as a link: the Button's link look, set inline with the words around it. */
	const LINK =
		'text-primary focus-visible:ring-ring/50 rounded-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3';
</script>

<p class="whitespace-pre-wrap break-words" data-slot="description-text">{#each parts as part, index (index)}{#if 'text' in part}{part.text}{:else}{@const thing = editor.entity(part.mention)}{#if thing && onmention}<button type="button" class={LINK} onclick={() => onmention(thing.id)}>{thing.name}</button>{:else if thing}<span class="text-primary font-medium">{thing.name}</span>{:else}<span class="text-fg-muted">{part.name}<span class="sr-only">, no longer on the map</span></span>{/if}{/if}{/each}</p>
