<script lang="ts">
	import { WORLD } from './config';
	import type { Editor } from './editor.svelte';
	import { niceScale } from './scale';
	import { pixelsPerMeter } from './view';

	let { editor }: { editor: Editor } = $props();

	const MAX_WIDTH_PX = 120;
	const step = $derived(niceScale(pixelsPerMeter(editor.view, WORLD, editor.viewport), MAX_WIDTH_PX));
</script>

<div
	class="bg-surface-raised/90 text-fg pointer-events-none absolute bottom-3 left-3 flex flex-col gap-1 rounded-md border px-2 py-1.5 shadow-sm"
	aria-label="Scale: {step.label}"
	role="img"
>
	<span class="text-xs tabular-nums">{step.label}</span>
	<div class="border-fg h-1.5 border-x border-b" style:width="{step.widthPx}px"></div>
</div>
