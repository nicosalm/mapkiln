<!--
	One map at a few stops (its latitudes, its styles), filling the frame it is given, with the switch
	between stops over its corner. On the tour of what MapKiln does it goes from the first stop to the
	last, fading from one to the next and a bar filling under the stop shown until the next
	(`dwell-bar.svelte`); off it, it holds the stop chosen.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import type { Picture } from '../../read-ahead';
	import * as ToggleGroup from '../ui/toggle-group/index.js';
	import DwellBar from './dwell-bar.svelte';
	import { Paging } from './paging.svelte';
	import type { TourStep } from './tour';

	interface Stop {
		id: string;
		/** The stop's name on the switch: a style's name, a latitude in degrees. */
		label: string;
		picture: Picture;
		alt: string;
	}

	let {
		stops,
		name,
		start = 0,
		width,
		height,
		tour,
	}: {
		stops: readonly Stop[];
		/** What the stops are, as the editor names it: the switch's name. */
		name: string;
		/** The stop it opens at off the tour. */
		start?: number;
		width: number;
		height: number;
		tour?: TourStep;
	} = $props();

	const paging = new Paging(
		untrack(() => stops.length),
		untrack(() => start),
		() => tour,
	);
	const shown = $derived(stops[paging.index]);

	function choose(value: string) {
		const index = stops.findIndex((stop) => stop.id === value);
		if (index >= 0) paging.choose(index);
	}
</script>

{#each stops as stop (stop.id)}
	{@const visible = stop === shown}
	<img
		{...stop.picture}
		{width}
		{height}
		alt={visible ? stop.alt : ''}
		aria-hidden={visible ? undefined : 'true'}
		class={[
			'absolute inset-0 size-full object-cover transition-opacity duration-(--duration-crossfade)',
			visible ? 'opacity-100' : 'opacity-0',
		]}
		loading="lazy"
		decoding="async"
	/>
{/each}
<!-- The ground is the switch's own: the stop held down is see-through by night, and the map would show in it. -->
<ToggleGroup.Root
	type="single"
	value={shown?.id}
	onValueChange={choose}
	variant="outline"
	size="sm"
	aria-label={name}
	class="bg-surface absolute top-3 right-3"
>
	{#each stops as stop (stop.id)}
		<ToggleGroup.Item value={stop.id} class="relative overflow-hidden">
			{#if paging.pages && stop === shown}<DwellBar fraction={paging.fraction} />{/if}
			<span class="relative">{stop.label}</span>
		</ToggleGroup.Item>
	{/each}
</ToggleGroup.Root>
