<!--
	A page with little to say (one not found, a code to redeem): its few lines, and an ink scene
	beside them, near enough to belong to them. Too narrow a window shows the lines alone.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { SITE_COLUMN } from './site.js';

	let { scene, children }: { scene?: Snippet; children: Snippet } = $props();
</script>

<section class="{SITE_COLUMN} py-16 sm:py-24">
	<div class="flex max-w-4xl items-center justify-between gap-12">
		<div class="flex min-w-0 max-w-2xl flex-col gap-6">{@render children()}</div>
		{#if scene}<div class="shrink-0 max-md:hidden">{@render scene()}</div>{/if}
	</div>
</section>
