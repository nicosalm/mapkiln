<!--
	The mascot: a pixel ember that stands on the site footer's top line, over the kiln. Its flame
	sways and it blinks now and then (`animate-ember-*` in `routes/layout.css`); where motion is
	unwanted it stands still. It is decoration, hidden from a screen reader.
-->
<script lang="ts">
	import { EMBER, EMBER_FILLS } from './ember-frames.js';
	import { pixelRuns } from './pixel-runs.js';

	/** CSS pixels to a sprite's pixel, as on the footer's line: a whole number keeps its edges crisp. */
	const PIXEL_PX = 2;

	let {
		class: className,
		style,
		pixelPx = PIXEL_PX,
	}: { class?: string; style?: string; pixelPx?: number } = $props();
	const SWAY_CLASSES = [
		'animate-ember-f0',
		'invisible animate-ember-f1',
		'invisible animate-ember-f2',
		'invisible animate-ember-f3',
	];
	const columns = EMBER.blink[0]?.length ?? 0;
	const rows = EMBER.blink.length;
</script>

<svg
	viewBox="0 0 {columns} {rows}"
	width={columns * pixelPx}
	height={rows * pixelPx}
	shape-rendering="crispEdges"
	aria-hidden="true"
	data-slot="mascot"
	class={className}
	{style}
>
	<g class="animate-ember-awake">
		{#each EMBER.sway as frame, i (i)}
			<g class={SWAY_CLASSES[i]} data-frame={i}>
				{#each pixelRuns(frame, EMBER_FILLS) as run (`${run.x},${run.y}`)}
					<rect x={run.x} y={run.y} width={run.width} height="1" fill={run.fill} />
				{/each}
			</g>
		{/each}
	</g>
	<g class="animate-ember-blink opacity-0" data-frame="blink">
		{#each pixelRuns(EMBER.blink, EMBER_FILLS) as run (`${run.x},${run.y}`)}
			<rect x={run.x} y={run.y} width={run.width} height="1" fill={run.fill} />
		{/each}
	</g>
</svg>
