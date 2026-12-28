<!--
	A short recording of the app that plays on a loop, muted, with a button to pause it (WCAG
	2.2.2). Until it plays it stands on the still `stillOf` gives. One below the first screen is
	read once it comes within a screen of the window, and plays only while it is there (PLAN D124).
	On the tour of what MapKiln does it waits on its first frame until the tour reaches it in sight,
	plays once through, saying how far it is, and then the tour moves on.
-->
<script lang="ts">
	import PauseIcon from '@lucide/svelte/icons/pause';
	import PlayIcon from '@lucide/svelte/icons/play';
	import { untrack } from 'svelte';
	import { FROSTED } from '../../styles/surfaces.js';
	import { playsByItself, type Recording, stillOf } from './recording';
	import { runClock, type TourStep } from './tour';

	let {
		recording,
		width,
		height,
		label,
		eager = false,
		tour,
		class: className = '',
	}: {
		recording: Recording;
		width: number;
		height: number;
		label: string;
		/** Drawn only where it is in sight, as on the page's first screen or in a slide: read at once rather than once near the window. */
		eager?: boolean;
		tour?: TourStep;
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
	/** On the tour, whether the tour has run on it yet: until then it waits, so it is seen from its start. */
	let begun = $state(false);
	const waits = $derived((tour?.on ?? false) && !begun);

	$effect(() => {
		if (tour?.running) begun = true;
	});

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
		if (playing && near && !waits) play(video);
		else video.pause();
	});

	function play(shown: HTMLVideoElement) {
		void shown.play().catch((error: unknown) => {
			if (!(error instanceof DOMException && error.name === REFUSED)) return;
			playing = false;
			tour?.stop();
		});
	}

	$effect(() => {
		const shown = video;
		if (!shown || !tour?.on || !playing) return;
		return runClock(() => {
			if (Number.isFinite(shown.duration)) tour.report(shown.currentTime / shown.duration);
		});
	});

	/** Played through on the tour: on to the next step, or round again while the tour rests. */
	function onended() {
		if (!video) return;
		if (tour?.running) tour.report(1);
		else {
			video.currentTime = 0;
			play(video);
		}
	}

	function toggle() {
		playing = !playing;
		tour?.stop();
	}
</script>

<div class="relative {className}">
	<video
		bind:this={video}
		src={reached ? recording.src : undefined}
		poster={reached ? stillOf(recording, playsAtOnce) : undefined}
		{width}
		{height}
		muted
		loop={!tour?.on}
		playsinline
		preload="metadata"
		aria-label={label}
		class="block size-full object-cover"
		{onended}
	></video>
	<button
		type="button"
		class="{FROSTED} text-fg focus-visible:ring-focus-ring/50 absolute right-3 bottom-3 flex size-8 items-center justify-center rounded-full border outline-none focus-visible:ring-3"
		aria-label={playing ? 'Pause the recording' : 'Play the recording'}
		onclick={toggle}
	>
		{#if playing}<PauseIcon class="size-4" />{:else}<PlayIcon class="size-4" />{/if}
	</button>
</div>
