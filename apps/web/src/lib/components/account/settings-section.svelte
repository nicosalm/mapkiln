<!--
	A section of account settings (PLAN D98): its name in the column a profile has down its left, and
	its settings on a card beside it. On a narrow page it is one panel, its name in the panel's bar.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { SETTINGS_CARD, SETTINGS_HEAD, SETTINGS_SECTION } from '../../styles/surfaces.js';

	let {
		id,
		title,
		aside,
		children,
	}: {
		/** The heading's id, which names the section. */
		id: string;
		title: string;
		/** A link that goes with the section's name. */
		aside?: Snippet;
		children: Snippet;
	} = $props();
</script>

<section aria-labelledby={id} class={SETTINGS_SECTION}>
	<div class={SETTINGS_HEAD}>
		<h2 {id} class="text-sm font-semibold lg:text-lg lg:tracking-tight">{title}</h2>
		{@render aside?.()}
	</div>
	<div class={SETTINGS_CARD}>{@render children()}</div>
</section>
