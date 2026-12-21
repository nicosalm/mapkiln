<!--
	The head of a page of the site (PLAN D131): its name and summary on the grid of dots, and for
	some an ink picture at the end: a mark centered on the text beside it, or a scene that stands on
	the line under the head.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { SITE_TEXT, SITE_TITLE } from '../../styles/type.js';
	import SiteBand from './site-band.svelte';

	let {
		title,
		summary,
		width = '',
		emblem,
		scene,
	}: {
		title: string;
		summary: string;
		/** The width of what the page holds, as a class, where it is narrower than the site's column: the picture ends at its edge. */
		width?: string;
		/** Left off a phone, which has no room beside the text. */
		emblem?: Snippet;
		/** Wider than a mark, so left off a tablet too. */
		scene?: Snippet;
	} = $props();
</script>

<SiteBand tone="raised" dots class="py-10">
	<div class="{width} flex items-center justify-between gap-8">
		<div class="flex flex-col gap-3">
			<h1 class={SITE_TITLE}>{title}</h1>
			<p class="{SITE_TEXT} max-w-2xl" data-slot="summary">{summary}</p>
		</div>
		{#if emblem}<div class="shrink-0 max-sm:hidden">{@render emblem()}</div>{/if}
		{#if scene}<div class="-mb-10 shrink-0 self-end max-lg:hidden">{@render scene()}</div>{/if}
	</div>
</SiteBand>
