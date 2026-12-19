<script lang="ts">
	import { READOUT } from '../styles/surfaces.js';
	import type { Editor } from './editor.svelte';
	import { formatDistance } from './scale';
	import { worldToScreen } from './view';

	let { editor }: { editor: Editor } = $props();

	/** The label sits just past the end of the line, kept inside the canvas. */
	const OFFSET_PX = 12;
	const EDGE_MARGIN_PX = 72;

	const measurement = $derived(editor.tool === 'measure' ? editor.measurement : undefined);
	const measuredM = $derived(measurement && editor.measuredM);
	const distance = $derived(measuredM === undefined ? undefined : formatDistance(measuredM, editor.units));
	const position = $derived.by(() => {
		if (!measurement) return undefined;
		const end = worldToScreen(measurement.to, editor.view, editor.bounds, editor.viewport);
		return {
			x: Math.min(editor.viewport.widthPx - EDGE_MARGIN_PX, Math.max(0, end.x + OFFSET_PX)),
			y: Math.min(editor.viewport.heightPx - EDGE_MARGIN_PX, Math.max(0, end.y + OFFSET_PX)),
		};
	});
</script>

{#if measurement && position && distance}
	<div
		class="{READOUT} pointer-events-none absolute px-2 py-1 font-mono text-xs tabular-nums"
		style:left="{position.x}px"
		style:top="{position.y}px"
		aria-hidden="true"
	>
		{distance}
	</div>
{/if}
<p class="sr-only" aria-live="polite">{measurement && !editor.measuring ? `Measured ${distance}` : ''}</p>
