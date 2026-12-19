<!--
	A picture of a map on a site page, framed as the editor frames one (PLAN D131): a tile with a
	slim bar over it naming what it shows, and at the bar's other end any switch for what it shows.
	It fills the height it is given, its picture taking what the bar leaves.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { PAGE_CARD } from '../../styles/surfaces.js';
	import KilnMark from '../brand/kiln-mark.svelte';

	let {
		title,
		controls,
		children,
	}: {
		/** What the picture shows: its style or its latitude, as the editor names them. */
		title: string;
		/** A switch for what it shows, at the bar's end. Below the small breakpoint it stands in for the title. */
		controls?: Snippet;
		children: Snippet;
	} = $props();

	const uid = $props.id();
</script>

<!-- Named by its title rather than a figcaption, which could not share the bar with the switch. -->
<figure aria-labelledby="{uid}-title" class="{PAGE_CARD} flex h-full flex-col overflow-hidden font-sans">
	<div class="bg-surface flex h-10 shrink-0 items-center gap-2 border-b px-3 text-xs font-medium">
		<KilnMark class="h-3.5 w-auto" />
		<span id="{uid}-title" class={[controls && 'max-sm:sr-only']}>{title}</span>
		{#if controls}<div class="ml-auto">{@render controls()}</div>{/if}
	</div>
	<div class="relative min-h-0 flex-1">{@render children()}</div>
</figure>
