<!--
	The brush's size, between what makes it larger and what makes it smaller: down a column with
	the larger on top, or along a row with the smaller first, as the zoom has them. It keeps its
	place while the tool in hand has no brush, so choosing a tool never moves what is beside it.
-->
<script lang="ts">
	import MinusIcon from '@lucide/svelte/icons/minus';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import { FLOAT_CARD } from '../styles/surfaces';
	import { BRUSH_MIN_PX } from './config';
	import type { ToolbarEditor } from './editor-toolbar.svelte';
	import { SHORTCUTS } from './shortcuts';
	import ToolButton from './tool-button.svelte';
	import { finestBrushReason, toolBrushes, toolById } from './tools';

	let { editor, row = false }: { editor: ToolbarEditor; row?: boolean } = $props();

	const inHand = $derived(toolById(editor.tool));
	const brushes = $derived(toolBrushes(inHand));
	/** The smaller buttons of a row leave no corner free for a key: it is told in the tooltip alone. */
	const look = $derived(
		row ? ({ size: 'icon', side: 'top', cue: false } as const) : ({ size: 'icon-lg', side: 'right' } as const),
	);
</script>

{#snippet larger()}
	<ToolButton
		{...look}
		label="Larger brush"
		icon={PlusIcon}
		binding={SHORTCUTS.brushLarger}
		disabledReason={editor.canGrowBrush ? undefined : 'Largest brush size'}
		onclick={() => editor.resizeBrush(1)}
	/>
{/snippet}
{#snippet smaller()}
	<ToolButton
		{...look}
		label="Smaller brush"
		icon={MinusIcon}
		binding={SHORTCUTS.brushSmaller}
		disabledReason={editor.canShrinkBrush
			? undefined
			: editor.brush.paintPx > BRUSH_MIN_PX
				? finestBrushReason(inHand, editor.content)
				: 'Smallest brush size'}
		onclick={() => editor.resizeBrush(-1)}
	/>
{/snippet}

<div
	class={[FLOAT_CARD, 'pointer-events-auto flex items-center p-1', row ? 'gap-0.5' : 'flex-col', !brushes && 'invisible']}
	inert={!brushes}
	data-slot="brush-size"
>
	{@render (row ? smaller : larger)()}
	<span class={['text-fg-muted font-mono text-xs tabular-nums', row && 'min-w-10 text-center']}><span class="sr-only">Brush size </span>{editor.brush.paintPx}px</span>
	{@render (row ? larger : smaller)()}
</div>
