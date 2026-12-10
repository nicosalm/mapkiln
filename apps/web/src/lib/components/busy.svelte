<!--
	The name of something being done right now ("Saving"), with the three dots of its ellipsis
	coming up in turn, so the work reads as under way. An ellipsis that says a dialog follows
	("Export image…") stays as written. The name and its dots are one piece, so a button sets no gap
	between them, and are read aloud as the name with its ellipsis. The dots stand still for someone
	who asked for reduced motion.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let { children }: { children: Snippet } = $props();

	const DOTS = [0, 1, 2] as const;
	/** Each dot starts this share of a pass after the one before, so the three never rise together. */
	const STAGGER_SHARE = 1 / 6;
</script>

<span data-slot="busy">
	{@render children()}<!-- One picture named as the ellipsis, inline: a name read from what a button shows comes out as "Saving…", with no gap. --><span
		role="img"
		aria-label="…"
		>{#each DOTS as dot (dot)}<span aria-hidden="true" class="animate-busy-dot motion-reduce:animate-none" style:animation-delay="calc(var(--duration-busy-dots) * {dot * STAGGER_SHARE})">.</span>{/each}</span
	>
</span>
