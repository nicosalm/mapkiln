<!--
	A short recording of the app that plays on a loop, muted, with a button to pause it (WCAG
	2.2.2). Until it plays it stands on the still `stillOf` gives. One below the first screen is
	read once it comes within a screen of the window, and plays only while it is there (PLAN D124).
-->
<script lang="ts">
	import PauseIcon from '@lucide/svelte/icons/pause';
	import PlayIcon from '@lucide/svelte/icons/play';
	import { untrack } from 'svelte';
	import { FROSTED } from '../../styles/surfaces.js';
	import { playsByItself, type Recording, stillOf } from './recording';

	let {
		recording,
		width,
		height,
		label,
		eager = false,
		class: className = '',
	}: {
		recording: Recording;
		width: number;
		height: number;
		label: string;
		/** On the page's first screen: read with the page rather than once near the window. */
		eager?: boolean;
		class?: string;
	} = $props();

	/** How far from the window a recording is read and played: a screen's height either way. */
	const NEAR_MARGIN = '100% 0px';
	/** Where autoplay is refused (a phone saving power, say), the recording waits for its button. */
	const REFUSED = 'NotAllowedError';

	let video = $state<HTMLVideoElement>();
	const playsAtOnce = untrack(playsByItself);
	let playing = $state(playsAtOnce);
	/** Whether it is within a screen of the window now, and whether it has been: its files are read once it has. */
	let near = $state(untrack(() => eager));
	let reached = $state(untrack(() => eager));

	$effect(() => {
		if (!video) return;
		const watcher = new IntersectionObserver(
			([entry]) => {
				near = entry?.isIntersecting ?? false;
				if (near) reached = true;
			},
			{ rootMargin: NEAR_MARGIN },
		);
		watcher.observe(video);
		return () => watcher.disconnect();
	});

	$effect(() => {
		if (!video || !reached) return;
		if (playing && near) {
			void video.play().catch((error: unknown) => {
				if (error instanceof DOMException && error.name === REFUSED) playing = false;
			});
		} else video.pause();
	});
</script>

<div class="relative {className}">
	<video
		bind:this={video}
		src={reached ? recording.src : undefined}
		poster={reached ? stillOf(recording, playsAtOnce) : undefined}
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
