<!--
	A named thing's description as it reads: its words, set as the little Markdown it may use
	(paragraphs, headings, lists, bold, italic), and each named thing it mentions by the name that
	thing bears now. A thing mentioned and gone since stands by the name it bore as it went, dimmed.
	Where mentions can be followed, each thing still there is a link to it. `compact` sets it for a
	glance, as in the cue on the map: its headings as bold lines, its blocks closer.
-->
<script lang="ts">
	import type { DescriptionPart, NamedEntity } from '@map/doc';
	import type { Snippet } from 'svelte';
	import ClippedText from '../components/clipped-text.svelte';
	import { INLINE_LINK } from '../styles/surfaces.js';
	import { type Inline, readDescription } from './description-markdown';
	import type { Editor } from './editor.svelte';

	let {
		editor,
		parts,
		onmention,
		preview,
		compact = false,
	}: {
		editor: Editor;
		parts: readonly DescriptionPart[];
		/** Follows a mention to the thing it names, given that thing's id. */
		onmention?: (id: string) => void;
		/** What pointing at a mention that can be followed shows of the thing it names. */
		preview?: Snippet<[NamedEntity]>;
		compact?: boolean;
	} = $props();

	const blocks = $derived(readDescription(parts));
	/** The space between blocks: a line's worth as a page sets it, half that at a glance. */
	const blocksGap = $derived(compact ? 'gap-1' : 'gap-3');

	const LINK = INLINE_LINK;
</script>

<!-- Each inline snippet is one line: a space between tags would show between words. -->
{#snippet inline(children: readonly Inline[])}{#each children as child, index (index)}{#if child.kind === 'text'}{child.text}{:else if child.kind === 'break'}<br />{:else if child.kind === 'strong'}<strong class="font-semibold">{@render inline(child.children)}</strong>{:else if child.kind === 'em'}<em>{@render inline(child.children)}</em>{:else}{@render mention(child.part)}{/if}{/each}{/snippet}

{#snippet mention(part: { mention: string; name: string })}{@const thing = editor.entity(part.mention)}{#if thing && onmention && preview}<ClippedText text={thing.name} always>{#snippet element({ reveal })}<button {@attach reveal} type="button" class={LINK} onclick={() => onmention(thing.id)}>{thing.name}</button>{/snippet}{#snippet body()}{@render preview(thing)}{/snippet}</ClippedText>{:else if thing && onmention}<button type="button" class={LINK} onclick={() => onmention(thing.id)}>{thing.name}</button>{:else if thing}<span class="font-medium">{thing.name}</span>{:else}<span class="text-fg-muted">{part.name}<span class="sr-only">, no longer on the map</span></span>{/if}{/snippet}

<div class="flex flex-col break-words {blocksGap}" data-slot="description-text">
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
