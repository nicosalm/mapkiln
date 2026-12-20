<!--
	The selected peak's controls (PLAN D10), in a small bar over it, as a name has its own: take
	it off the map, set it a step smaller or larger, make it a volcano, and let it be as the
	terrain makes it again. With the Peak tool in hand, where the world is edited, while the peak
	is not being dragged.
-->
<script lang="ts">
	import ExpandIcon from '@lucide/svelte/icons/expand';
	import FlameIcon from '@lucide/svelte/icons/flame';
	import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
	import ShrinkIcon from '@lucide/svelte/icons/shrink';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Separator } from '#lib/components/ui/separator/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { FLOAT_CARD, UNAVAILABLE } from '#lib/styles/surfaces.js';
	import { NAME_BAR_GAP_PX } from './config';
	import type { Editor } from './editor.svelte';
	import ShortcutHint from './shortcut-hint.svelte';
	import { ariaShortcut, SHORTCUTS } from './shortcuts';
	import { nextScale } from './sizes';
	import { timesOf } from './times';
	import ToolButton from './tool-button.svelte';

	let { editor }: { editor: Editor } = $props();

	const HALF = 0.5;
	/** What a click on the size does: the peak goes back to the size its place makes it. */
	const RESET_SIZE = 'Reset size';
	/** Why a control does nothing where the peak is as the terrain makes it. */
	const ALREADY = 'Already default';
	/** A divider between the bar's groups of controls. */
	const GROUP_GAP = 'mx-0.5 data-vertical:h-5 data-vertical:self-center';

	let width = $state(0);
	let height = $state(0);

	const peak = $derived(editor.barPeak);
	const scale = $derived(peak ? editor.peaks.scale : 1);
	const volcano = $derived(peak ? editor.peaks.isVolcano : false);
	const patched = $derived(peak ? editor.peaks.isPatched : false);
	/** Where the round of its foot is drawn on the canvas: its middle across, its top and its bottom. */
	const over = $derived.by(() => {
		if (!peak) return undefined;
		const middle = editor.screenOf({ x: peak.x, y: peak.y });
		const top = editor.screenOf({ x: peak.x, y: peak.y - peak.footM });
		const bottom = editor.screenOf({ x: peak.x, y: peak.y + peak.footM });
		return {
			x: middle.x,
			summit: middle.y,
			top: Math.min(top.y, middle.y),
			bottom: Math.max(bottom.y, middle.y),
		};
	});
	/** Kept wholly on the canvas: above the peak where it has room, below it where it has not. */
	const left = $derived(
		over
			? Math.min(
					Math.max(over.x - width * HALF, NAME_BAR_GAP_PX),
					editor.viewport.widthPx - width - NAME_BAR_GAP_PX,
				)
			: 0,
	);
	/**
	 * Above the round of its foot where that is on the canvas, below it where that is; over its
	 * summit when the round is larger than the view; and on the canvas whatever it is.
	 */
	const top = $derived.by(() => {
		if (!over) return 0;
		const lowest = editor.viewport.heightPx - height - NAME_BAR_GAP_PX;
		const fits = (y: number) => y >= NAME_BAR_GAP_PX && y <= lowest;
		const above = over.top - NAME_BAR_GAP_PX - height;
		const below = over.bottom + NAME_BAR_GAP_PX;
		const chosen = fits(above) ? above : fits(below) ? below : over.summit - NAME_BAR_GAP_PX - height;
		return Math.min(Math.max(chosen, NAME_BAR_GAP_PX), lowest);
	});
</script>

{#if peak && over}
	<div
		role="toolbar"
		aria-label="Peak"
		class="{FLOAT_CARD} absolute top-0 left-0 z-10 flex items-center gap-0.5 p-1"
		style:transform="translate({left}px, {top}px)"
		bind:clientWidth={width}
		bind:clientHeight={height}
		data-slot="peak-bar"
	>
		<ToolButton label="Remove peak" icon={Trash2Icon} side="top" onclick={() => editor.peaks.remove()} />
		<Separator orientation="vertical" class={GROUP_GAP} />
		<ToolButton
			label="Smaller peak"
			icon={ShrinkIcon}
			binding={SHORTCUTS.barSmaller}
			side="top"
			disabledReason={nextScale(scale, -1, editor.peaks.steps) === undefined ? 'Smallest size' : undefined}
			onclick={() => editor.peaks.resize(-1)}
		/>
		<!-- The size it is made at, which a click takes back to its own: it stays in reach when there is nothing to take back, so its tooltip says so. -->
		<Tooltip.Root>
			<Tooltip.Trigger>
				{#snippet child({ props })}
					<Button
						{...props}
						variant="ghost"
						size="sm"
						class="min-w-12 font-mono tabular-nums {UNAVAILABLE}"
						aria-label={`${RESET_SIZE}, ${timesOf(scale)}`}
						aria-keyshortcuts={ariaShortcut(SHORTCUTS.barSize)}
						aria-disabled={scale === 1 ? 'true' : undefined}
						onclick={() => {
							if (scale !== 1) editor.peaks.resize(0);
						}}
					>
						{timesOf(scale)}
					</Button>
				{/snippet}
			</Tooltip.Trigger>
			<Tooltip.Content side="top" class={scale === 1 ? 'flex-col items-start gap-1' : 'flex items-center gap-2'}>
				{#if scale === 1}
					<div class="flex items-center gap-2 font-medium">{RESET_SIZE} <ShortcutHint binding={SHORTCUTS.barSize} /></div>
					<p class="opacity-80">{ALREADY}</p>
				{:else}
					{RESET_SIZE}
					<ShortcutHint binding={SHORTCUTS.barSize} />
				{/if}
			</Tooltip.Content>
		</Tooltip.Root>
		<ToolButton
			label="Larger peak"
			icon={ExpandIcon}
			binding={SHORTCUTS.barLarger}
			side="top"
			disabledReason={nextScale(scale, 1, editor.peaks.steps) === undefined ? 'Largest size' : undefined}
			onclick={() => editor.peaks.resize(1)}
		/>
		<Separator orientation="vertical" class={GROUP_GAP} />
		<ToolButton
			label="Volcano"
			icon={FlameIcon}
			binding={SHORTCUTS.peakShape}
			side="top"
			pressed={volcano}
			onclick={() => editor.peaks.toggleVolcano()}
		/>
		<Separator orientation="vertical" class={GROUP_GAP} />
		<ToolButton
			label="Reset peak"
			icon={RotateCcwIcon}
			binding={SHORTCUTS.barDefault}
			side="top"
			disabledReason={patched ? undefined : ALREADY}
			onclick={() => editor.peaks.reset()}
		/>
		<span class="sr-only" aria-live="polite">{`Made at ${timesOf(scale)}${volcano ? ', a volcano' : ''}`}</span>
	</div>
{/if}
