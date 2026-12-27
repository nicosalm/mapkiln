<!--
	The rows centered over the top of the map: a tool's options, and the notices. A row moves aside
	from an open panel, as the bar over a selected name does (PLAN D157).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { MAP_SECOND_ROW, MAP_TOP_ROW } from '../styles/surfaces.js';
	import { NAME_BAR_GAP_PX } from './config';
	import { centeredAcross, type Viewport } from './view';

	let {
		viewport,
		second = false,
		class: className,
		children,
		...rest
	}: HTMLAttributes<HTMLDivElement> & {
		viewport?: Viewport;
		/** One row down, below a tool's options. */
		second?: boolean;
		children: Snippet;
	} = $props();

	let widthPx = $state(0);
	/** Where the row begins beside an open panel. Without one, the row's own class centers it. */
	const leftPx = $derived(
		viewport?.coveredPx ? centeredAcross(viewport.widthPx / 2, widthPx, NAME_BAR_GAP_PX, viewport) : undefined,
	);
</script>

<div
	{...rest}
	bind:offsetWidth={widthPx}
	class={[second ? MAP_SECOND_ROW : MAP_TOP_ROW, 'w-max', className]}
	style:left={leftPx === undefined ? undefined : `${leftPx}px`}
	style:translate={leftPx === undefined ? undefined : 'none'}
>
	{@render children()}
</div>
