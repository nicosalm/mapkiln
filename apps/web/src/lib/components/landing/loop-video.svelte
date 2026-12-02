<!--
	A short recording of the app that plays on a loop, muted, with a button to pause it (WCAG
	2.2.2). Where motion is unwanted it starts paused on its poster.
-->
<script lang="ts">
	import PauseIcon from '@lucide/svelte/icons/pause';
	import PlayIcon from '@lucide/svelte/icons/play';
	import { untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { FROSTED } from '../../styles/surfaces.js';

	let {
		src,
		poster,
		width,
		height,
		label,
		class: className = '',
	}: { src: string; poster: string; width: number; height: number; label: string; class?: string } = $props();

	let video = $state<HTMLVideoElement>();
	let playing = $state(untrack(() => !prefersReducedMotion.current));

	$effect(() => {
		if (!video) return;
		if (playing) void video.play().catch(() => (playing = false));
		else video.pause();
	});
</script>

<div class="relative {className}">
	<video
		bind:this={video}
		{src}
		{poster}
		{width}
		{height}
		muted
		loop
		playsinline
		preload="metadata"
		aria-label={label}
		class="block h-auto w-full"
	></video>
	<button
		type="button"
		class="{FROSTED} text-fg focus-visible:ring-focus-ring/50 absolute right-3 bottom-3 flex size-8 items-center justify-center rounded-full border outline-none focus-visible:ring-3"
		aria-label={playing ? 'Pause the recording' : 'Play the recording'}
		onclick={() => (playing = !playing)}
	>
		{#if playing}<PauseIcon class="size-4" />{:else}<PlayIcon class="size-4" />{/if}
	</button>
</div>
