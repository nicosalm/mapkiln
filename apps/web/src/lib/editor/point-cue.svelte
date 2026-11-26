<!--
	What a click would do, said beside the pointer while pointing names things: the name of
	what is under it, or that it would be named, or whether the name being placed can go there.
-->
<script lang="ts">
	import type { Editor } from './editor.svelte';
	import { isSeeded, NAME_GROUPS, nounOf } from './names';
	import { toolById } from './tools';
	import { worldToScreen } from './view';

	let { editor }: { editor: Editor } = $props();

	/** The cue sits just past the pointer, kept inside the canvas. */
	const OFFSET_PX = 14;
	const EDGE_MARGIN_PX = 160;

	const pointed = $derived(
		toolById(editor.tool).points && !editor.naming ? editor.pointed : undefined,
	);
	const cue = $derived.by(() => {
		if (!pointed) return undefined;
		const [top] = pointed.found;
		const placing = editor.entity(editor.placingId);
		if (placing) {
			if (top) return { text: `Place ${placing.name} here` };
			// A seed's name goes to any thing of its kind; an area's stays on that area's ground.
			return isSeeded(placing.type)
				? { text: `No ${NAME_GROUPS[placing.type].noun} here` }
				: { text: `Outside ${placing.name}` };
		}
		if (!top) return undefined;
		const noun = nounOf(editor.content, top.thing);
		const named = editor.entity(top.entityId);
		return named ? { text: named.name, note: noun } : { text: `Name this ${noun}` };
	});
	const position = $derived.by(() => {
		if (!pointed) return undefined;
		const at = worldToScreen(pointed.page, editor.view, editor.bounds, editor.viewport);
		return {
			x: Math.min(editor.viewport.widthPx - EDGE_MARGIN_PX, Math.max(0, at.x + OFFSET_PX)),
			y: Math.min(editor.viewport.heightPx - OFFSET_PX * 2, Math.max(0, at.y + OFFSET_PX)),
		};
	});
</script>

{#if cue && position}
	<div
		class="bg-surface-raised/90 text-fg pointer-events-none absolute z-10 rounded-md border px-2 py-1 text-xs whitespace-nowrap shadow-sm"
		style:left="{position.x}px"
		style:top="{position.y}px"
		aria-hidden="true"
		data-slot="point-cue"
	>
		{cue.text}{#if cue.note}<span class="text-fg-muted">, {cue.note}</span>{/if}
	</div>
{/if}
<p class="sr-only" aria-live="polite">{cue ? `${cue.text}${cue.note ? `, ${cue.note}` : ''}` : ''}</p>
