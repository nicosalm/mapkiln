<!--
	A picture of a map on a site page, framed as the editor frames one (PLAN D131): a tile with a
	slim bar over it naming what it shows, and under it, where there is something to read off, a
	strip of readouts in the editor's figures.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { PAGE_CARD } from '../../styles/surfaces.js';
	import KilnMark from '../brand/kiln-mark.svelte';

	let {
		title,
		readouts = [],
		children,
	}: {
		/** What the picture shows: its style, as the editor's Style menu names it. */
		title: string;
		readouts?: readonly string[];
		children: Snippet;
	} = $props();
</script>

<figure class="{PAGE_CARD} flex flex-col overflow-hidden font-sans">
	<figcaption class="bg-surface flex h-8 items-center gap-2 border-b px-3 text-xs font-medium">
		<KilnMark class="h-3.5 w-auto" />
		{title}
	</figcaption>
	{@render children()}
	{#if readouts.length > 0}
		<ul class="bg-surface flex border-t text-xs">
			{#each readouts as readout (readout)}
				<li class="text-fg-muted border-r px-3 py-1.5 font-mono tabular-nums last:border-r-0">{readout}</li>
			{/each}
		</ul>
	{/if}
</figure>
