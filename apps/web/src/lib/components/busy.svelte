<!--
	The name of something being done right now ("Saving..."), its ellipsis written as text, with one
	dot beside it whose light comes and goes, so the work reads as under way. An ellipsis that says a
	dialog follows ("Export image...") is written as text alone. The dot is in the text's own color,
	so it reads on a filled button as on a page, and stands still for someone who asked for reduced
	motion. It is not read aloud: the name with its ellipsis is.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let { children }: { children: Snippet } = $props();
</script>

<span data-slot="busy" class="inline-flex items-center gap-1.5">
	<span>{@render children()}...</span>
	<span aria-hidden="true" data-busy-dot class="animate-busy-pulse size-1.5 shrink-0 rounded-full bg-current motion-reduce:animate-none"></span>
</span>
