<!--
	The head of a page that is a place to work in (Your worlds, Account, Admin, the gallery; PLAN
	D115): its name, with what acts on the whole page at the row's other end, over a rule, in the
	page's column and the interface's face. A line under the name says what the page holds, where
	that needs saying.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { SITE_COLUMN } from './site.js';

	let {
		title,
		actions,
		children,
	}: {
		title: string;
		actions?: Snippet;
		/** The line under the name. */
		children?: Snippet;
	} = $props();
</script>

<header class="{SITE_COLUMN} pt-8 font-sans">
	<div class="flex flex-col gap-1 border-b pb-5">
		<!-- As tall as a button, so the rule stands at one height whether the row holds any. -->
		<div class="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
			<h1 class="text-2xl font-semibold tracking-tight">{title}</h1>
			{#if actions}
				<div class="flex items-center gap-2">{@render actions()}</div>
			{/if}
		</div>
		{#if children}
			<p class="text-fg-muted text-sm">{@render children()}</p>
		{/if}
	</div>
</header>
