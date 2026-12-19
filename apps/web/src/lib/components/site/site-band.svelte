<!--
	A section of a site page as a band across the window, set off from the one before by a line
	(PLAN D131); the first has none, the bar's own line standing over it. Bands go between the
	raised ground and the sunken one, so each section reads as its own; a page's head and its
	closing call may lie on the editor's grid of dots. What the band holds stands in the site's
	column, laid out by `class`.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { SITE_COLUMN } from './site.js';

	let {
		tone = 'sunken',
		dots = false,
		labelledBy,
		class: className = '',
		children,
	}: {
		tone?: 'raised' | 'sunken';
		dots?: boolean;
		/** The heading that names the band, which makes it a region a screen reader can go to. */
		labelledBy?: string;
		class?: string;
		children: Snippet;
	} = $props();
</script>

<section
	aria-labelledby={labelledBy}
	data-slot="site-band"
	class={['border-t first:border-t-0', tone === 'raised' ? 'bg-surface' : 'bg-surface-sunken', dots && 'bg-dots']}
>
	<div class="{SITE_COLUMN} {className}">{@render children()}</div>
</section>
