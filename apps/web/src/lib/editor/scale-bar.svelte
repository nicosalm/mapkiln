<script lang="ts">
	import type { Editor } from './editor.svelte';
	import { formatDistance } from './scale';

	let { editor }: { editor: Editor } = $props();

	const bar = $derived(editor.scale);
	const segment = $derived(formatDistance(bar.meters / bar.segments));
	const segmentIndexes = $derived(Array.from({ length: bar.segments }, (_, index) => index));
	const description = $derived(
		`Scale: ${bar.label}, in ${bar.segments} segments of ${segment}.` +
			(editor.grid === 'off' ? '' : ` Solid grid squares are ${bar.label} across, finer ones ${segment}.`),
	);
</script>

<div
	class="bg-surface-raised/90 text-fg pointer-events-none absolute bottom-3 left-3 flex flex-col gap-1 rounded-md border px-2 py-1.5 shadow-sm"
	aria-label={description}
	role="img"
>
	<span class="text-xs tabular-nums">{bar.label}</span>
	<div class="border-fg flex h-1.5 border" style:width="{bar.widthPx}px">
		{#each segmentIndexes as index (index)}
			<div class={['flex-1', index % 2 === 0 && 'bg-fg']}></div>
		{/each}
	</div>
</div>
