<!-- A long list in a scroller of its own, with content above it that a test can make taller. -->
<script lang="ts">
	import WindowedRows from '../components/windowed-rows.svelte';

	let {
		count,
		keep,
		abovePx = 0,
		viewPx,
		rowRem,
	}: { count: number; keep?: string; abovePx?: number; viewPx: number; rowRem: number } = $props();

	let scroller = $state<HTMLElement>();
	const items = $derived(Array.from({ length: count }, (_, k) => `Town ${k}`));
</script>

<main>
	<div bind:this={scroller} data-testid="scroller" style:height="{viewPx}px" style:overflow-y="auto">
		<div>
			<div style:height="{abovePx}px"></div>
			<WindowedRows {items} keyOf={(town) => town} {rowRem} {scroller} {keep}>
				{#snippet item(town)}<button type="button">{town}</button>{/snippet}
			</WindowedRows>
		</div>
	</div>
	<button type="button">After the list</button>
</main>
