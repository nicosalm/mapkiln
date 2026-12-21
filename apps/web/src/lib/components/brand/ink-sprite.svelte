<!--
	One of the site's ink scenes or marks (`scenes/`), on the mascot's grid of two screen pixels to
	one, its colors following the theme. It is decoration, hidden from a screen reader.
-->
<script lang="ts">
	import { INK_FILLS } from './ink-fills.js';
	import { pixelPaths } from './pixel-runs.js';

	/** CSS pixels to a sprite's pixel: a whole number keeps its edges crisp. */
	const PIXEL_PX = 2;

	let { rows }: { rows: readonly string[] } = $props();
	const columns = $derived(rows[0]?.length ?? 0);
</script>

<svg
	viewBox="0 0 {columns} {rows.length}"
	width={columns * PIXEL_PX}
	height={rows.length * PIXEL_PX}
	shape-rendering="crispEdges"
	aria-hidden="true"
	data-slot="ink-sprite"
>
	{#each pixelPaths(rows, INK_FILLS) as { fill, d } (fill)}
		<path {d} {fill} />
	{/each}
</svg>
