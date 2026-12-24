<!--
	A named thing's description as it reads: its words, set as the little Markdown it may use
	(paragraphs, headings, lists, bold, italic), and each named thing it mentions by the name that
	thing bears now. A thing mentioned and gone since stands by the name it bore as it went, dimmed.
	Where mentions can be followed, each thing still there is drawn by `link`. `compact` sets it for
	a glance, as in the cue on the map: its headings as bold lines, its blocks closer. The blocks
	stand in plain block flow, so a box round them can clamp them to a number of lines.
-->
<script lang="ts">
	import type { DescriptionPart, NamedEntity } from '@map/doc';
	import type { Snippet } from 'svelte';
	import { type Inline, readDescription } from './description-markdown';
	import type { Editor } from './editor.svelte';

	let {
		editor,
		parts,
		link,
		compact = false,
	}: {
		editor: Editor;
		parts: readonly DescriptionPart[];
		/** How a mention of a thing still on the map is drawn where mentions can be followed. */
		link?: Snippet<[NamedEntity]>;
		compact?: boolean;
	} = $props();

	const blocks = $derived(readDescription(parts));
	/** The space between blocks. A page parts its paragraphs by a line, as the blank line between them is while they are written. */
	const blocksGap = $derived(compact ? 'space-y-1' : 'space-y-3 [&>p+p]:mt-[1lh]');
</script>

<!-- Each inline snippet is one line: a space between tags would show between words. -->
{#snippet inline(children: readonly Inline[])}{#each children as child, index (index)}{#if child.kind === 'text'}{child.text}{:else if child.kind === 'break'}<br />{:else if child.kind === 'strong'}<strong class="font-semibold">{@render inline(child.children)}</strong>{:else if child.kind === 'em'}<em>{@render inline(child.children)}</em>{:else}{@render mention(child.part)}{/if}{/each}{/snippet}

{#snippet mention(part: { mention: string; name: string })}{@const thing = editor.entity(part.mention)}{#if thing && link}{@render link(thing)}{:else if thing}<span class="font-medium">{thing.name}</span>{:else}<span class="text-fg-muted">{part.name}<span class="sr-only">, no longer on the map</span></span>{/if}{/snippet}

<div class="break-words {blocksGap}" data-slot="description-text">
	{#each blocks as block, index (index)}
		{#if block.kind === 'paragraph'}
			<p>{@render inline(block.children)}</p>
		{:else if block.kind === 'heading'}
			{#if compact}
				<p class="font-semibold">{@render inline(block.children)}</p>
			{:else}
				<h4 class="font-semibold">{@render inline(block.children)}</h4>
			{/if}
		{:else if block.ordered}
			<ol class="list-decimal pl-5">
				{#each block.items as item, i (i)}<li>{@render inline(item)}</li>{/each}
			</ol>
		{:else}
			<ul class="list-disc pl-5">
				{#each block.items as item, i (i)}<li>{@render inline(item)}</li>{/each}
			</ul>
		{/if}
	{/each}
</div>
