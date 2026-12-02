<!--
	One stretch of a world at a few latitudes, chosen by a switch under the picture: the climate each latitude gives it, in the page's color scheme. Until a latitude is chosen it pages through
	them by itself, an ember bar filling under the one shown until the next; it rests while the pointer
	or the focus is on it or it is out of sight, and not at all where motion is unwanted.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import * as ToggleGroup from '../ui/toggle-group/index.js';

	interface Stop {
		degrees: number;
		/** The picture at each width it is drawn at, for `srcset`. */
		sources: { src: string; width: number }[];
		alt: string;
	}

	let {
		stops,
		start,
		width,
		height,
		sizes,
	}: { stops: readonly Stop[]; start: number; width: number; height: number; sizes: string } = $props();

	/** The latitude shown: it opens at `start`, and from then on the paging or the switch decides. */
	let chosen = $state(untrack(() => String(start)));
	/** Whether it still pages by itself: until someone chooses a latitude. */
	let paging = $state(true);
	let held = $state(false);
	let seen = $state(false);
	let root = $state<HTMLElement>();

	const srcset = (stop: Stop) => stop.sources.map(({ src, width: w }) => `${src} ${w}w`).join(', ');
	const pages = $derived(paging && !prefersReducedMotion.current);

	function choose(value: string) {
		if (!value) return;
		chosen = value;
		paging = false;
	}

	/** The dwell bar under the latitude shown has filled: on to the next. */
	function next() {
		const at = stops.findIndex((stop) => String(stop.degrees) === chosen);
		chosen = String(stops[(at + 1) % stops.length]?.degrees ?? start);
	}

	$effect(() => {
		if (!root) return;
		const watcher = new IntersectionObserver(([entry]) => {
			seen = entry?.isIntersecting ?? false;
		});
		watcher.observe(root);
		return () => watcher.disconnect();
	});
</script>

<figure
	bind:this={root}
	class="flex flex-col gap-3"
	onpointerenter={() => (held = true)}
	onpointerleave={() => (held = false)}
	onfocusin={() => (held = true)}
	onfocusout={() => (held = false)}
>
	<div class="relative overflow-hidden rounded-md">
		{#each stops as stop, i (stop.degrees)}
			{@const shown = String(stop.degrees) === chosen}
			<img
				srcset={srcset(stop)}
				src={stop.sources.at(-1)?.src}
				{sizes}
				{width}
				{height}
				alt={shown ? stop.alt : ''}
				aria-hidden={shown ? undefined : 'true'}
				class={[
					'block h-auto w-full transition-opacity duration-(--duration-crossfade)',
					i > 0 && 'absolute inset-0',
					shown ? 'opacity-100' : 'opacity-0',
				]}
				loading="lazy"
				decoding="async"
			/>
		{/each}
	</div>
	<div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
		<p class="text-fg-muted text-sm">Pick a latitude to hold it there.</p>
		<ToggleGroup.Root type="single" value={chosen} onValueChange={choose} variant="outline" aria-label="Latitude">
			{#each stops as stop (stop.degrees)}
				{@const shown = String(stop.degrees) === chosen}
				<ToggleGroup.Item value={String(stop.degrees)} class="relative overflow-hidden">
					{#if pages && shown}
						<span
							class="dwell bg-primary pointer-events-none absolute inset-x-0 bottom-0 h-0.5"
							class:resting={held || !seen}
							aria-hidden="true"
							onanimationend={next}
						></span>
					{/if}
					<span class="relative">{stop.degrees}°</span>
				</ToggleGroup.Item>
			{/each}
		</ToggleGroup.Root>
	</div>
</figure>

<style>
	/* The bar's filling is the paging's clock: it rests when the bar does, and ends the dwell. */
	.dwell {
		transform-origin: left;
		animation: dwell var(--duration-dwell) linear forwards;
	}

	.resting {
		animation-play-state: paused;
	}

	@keyframes dwell {
		from {
			transform: scaleX(0);
		}

		to {
			transform: scaleX(1);
		}
	}
</style>
