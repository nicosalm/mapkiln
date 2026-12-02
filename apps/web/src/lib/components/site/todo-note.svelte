<!--
	Work still to do, shown in place on a page that is not public yet: the copy Nico is to write,
	a picture waiting on a milestone, a part of the page planned for R1. Drawn in the danger color
	inside a dashed edge so it can never be taken for the page itself. Remove each before launch.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		children,
		aspect,
		inline = false,
		class: className = '',
	}: {
		children: Snippet;
		/** Set for a picture still to come: the note stands in its place at this shape (`16 / 10`). */
		aspect?: string;
		/** Run on in a sentence rather than stand as a block. */
		inline?: boolean;
		class?: string;
	} = $props();
</script>

{#if inline}
	<span class="text-danger-text {className}" data-slot="todo">{@render children()}</span>
{:else}
	<p
		class={[
			'border-danger text-danger-text rounded-sm border border-dashed px-3 py-2 text-sm text-pretty',
			aspect && 'flex items-center justify-center p-8 text-center',
			className,
		]}
		style:aspect-ratio={aspect}
		data-slot="todo"
	>
		{@render children()}
	</p>
{/if}
