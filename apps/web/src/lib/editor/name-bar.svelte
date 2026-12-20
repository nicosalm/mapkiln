<!--
	The selected name's own controls (PLAN D85), in a small bar over its label: take it off the
	map (a settlement or a road with it, being what the name is of), hide it or show it again, set it a step smaller or larger, let it place itself again once it was put by hand,
	or let a sea's name reach as far as it would by default, and describe the thing it names.
	With Select in hand in Places, where the world is edited, while nothing else is under way.
	The description is written under the name, so the bar stays where it was pressed and the
	name described stays in sight.
-->
<script lang="ts">
	import AArrowDownIcon from '@lucide/svelte/icons/a-arrow-down';
	import AArrowUpIcon from '@lucide/svelte/icons/a-arrow-up';
	import EyeIcon from '@lucide/svelte/icons/eye';
	import EyeOffIcon from '@lucide/svelte/icons/eye-off';
	import NotebookPenIcon from '@lucide/svelte/icons/notebook-pen';
	import PinOffIcon from '@lucide/svelte/icons/pin-off';
	import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Separator } from '#lib/components/ui/separator/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { FLOAT_CARD, UNAVAILABLE } from '#lib/styles/surfaces.js';
	import { NAME_BAR_GAP_PX } from './config';
	import DescriptionCard from './description-card.svelte';
	import type { Editor } from './editor.svelte';
	import { isLine, isPoint } from './names';
	import ShortcutHint from './shortcut-hint.svelte';
	import { ariaShortcut, SHORTCUTS } from './shortcuts';
	import { nextScale } from './sizes';
	import { timesOf } from './times';
	import ToolButton from './tool-button.svelte';

	let { editor }: { editor: Editor } = $props();

	const HALF = 0.5;
	/** What a click on the size does: the name goes back to the size its style gives it. */
	const RESET_SIZE = 'Reset size';
	/** Why a control does nothing where the name is as it would be by itself. */
	const ALREADY = 'Already default';
	/** A divider between the bar's groups of controls. */
	const GROUP_GAP = 'mx-0.5 data-vertical:h-5 data-vertical:self-center';

	let width = $state(0);
	let height = $state(0);
	let cardWidth = $state(0);
	let cardHeight = $state(0);

	const entity = $derived(editor.barName);
	const describing = $derived(entity !== undefined && editor.describing === entity.id);
	/**
	 * Whether the description was being written as Description was pressed: the press takes the
	 * keyboard from it, which keeps it and closes it, and the click must not open it again.
	 */
	let keptByPress = false;
	const over = $derived(entity && editor.nameBarAt(entity));
	const hidden = $derived(entity ? editor.labelOf(entity.id)?.hidden === true : false);
	const scale = $derived(entity ? editor.nameScale(entity.id) : 1);
	const reset = $derived(entity && editor.resetOf(entity));
	const placed = $derived(entity ? editor.isPlacedByHand(entity.id) : false);
	const noun = $derived(entity ? editor.nounOfEntity(entity) : '');
	/** A settlement, a site or a road is taken off the map with its name; anything else loses its name alone. */
	const removeLabel = $derived(entity && (isPoint(entity.type) || isLine(entity.type)) ? `Remove ${noun}` : 'Remove name');
	/** Where something this wide starts, centered on the label and kept on the canvas from side to side. */
	const centered = (size: number) =>
		over
			? Math.min(
					Math.max(over.x - size * HALF, NAME_BAR_GAP_PX),
					editor.viewport.widthPx - size - NAME_BAR_GAP_PX,
				)
			: 0;
	/** Kept wholly on the canvas: above the label where it has room, below it where it has not. */
	const left = $derived(centered(width));
	const top = $derived.by(() => {
		if (!over) return 0;
		const above = over.top - NAME_BAR_GAP_PX - height;
		return above >= NAME_BAR_GAP_PX ? above : over.bottom + NAME_BAR_GAP_PX;
	});
	/** Where the description is written: under the label and the bar, or over them where the canvas ends below. */
	const cardTop = $derived.by(() => {
		if (!over) return 0;
		const under = Math.max(over.bottom, top + height) + NAME_BAR_GAP_PX;
		const above = Math.min(over.top, top) - NAME_BAR_GAP_PX - cardHeight;
		const fitsUnder = under + cardHeight <= editor.viewport.heightPx - NAME_BAR_GAP_PX;
		return fitsUnder || above < NAME_BAR_GAP_PX ? under : above;
	});
	const resetLabel = $derived(reset === 'reach' ? 'Default reach' : 'Default placement');
</script>

{#if entity && over}
	<div
		role="toolbar"
		aria-label={`Name of the ${noun}`}
		class="{FLOAT_CARD} absolute top-0 left-0 z-10 flex items-center gap-0.5 p-1"
		style:transform="translate({left}px, {top}px)"
		bind:clientWidth={width}
		bind:clientHeight={height}
		data-slot="name-bar"
	>
		<ToolButton label={removeLabel} icon={Trash2Icon} side="top" onclick={() => editor.removeSelected()} />
		<Separator orientation="vertical" class={GROUP_GAP} />
		<!-- Says what a click does: a shown name is hidden, a hidden one shown again. -->
		<ToolButton
			label={hidden ? 'Show name' : 'Hide name'}
			icon={hidden ? EyeIcon : EyeOffIcon}
			binding={SHORTCUTS.nameHidden}
			side="top"
			onclick={() => editor.hideName(entity.id, !hidden)}
		/>
		<Separator orientation="vertical" class={GROUP_GAP} />
		<ToolButton
			label="Smaller name"
			icon={AArrowDownIcon}
			binding={SHORTCUTS.barSmaller}
			side="top"
			disabledReason={nextScale(scale, -1) === undefined ? 'Smallest size' : undefined}
			onclick={() => editor.resizeName(entity.id, -1)}
		/>
		<!-- The size it is set at, which a click takes back to its own: it stays in reach when there is nothing to take back, so its tooltip says so. -->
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
							if (scale !== 1) editor.resizeName(entity.id, 0);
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
			label="Larger name"
			icon={AArrowUpIcon}
			binding={SHORTCUTS.barLarger}
			side="top"
			disabledReason={nextScale(scale, 1) === undefined ? 'Largest size' : undefined}
			onclick={() => editor.resizeName(entity.id, 1)}
		/>
		{#if reset}
			<Separator orientation="vertical" class={GROUP_GAP} />
			<ToolButton
				label={resetLabel}
				icon={reset === 'reach' ? RotateCcwIcon : PinOffIcon}
				binding={SHORTCUTS.barDefault}
				side="top"
				disabledReason={placed ? undefined : ALREADY}
				onclick={() => editor.placeByItself(entity.id)}
			/>
		{/if}
		<Separator orientation="vertical" class={GROUP_GAP} />
		<span
			class="inline-flex"
			onpointerdowncapture={() => {
				keptByPress = describing;
			}}
		>
			<ToolButton
				label="Description"
				icon={NotebookPenIcon}
				binding={SHORTCUTS.barDescribe}
				side="top"
				pressed={describing}
				onclick={() => {
					if (!keptByPress) editor.describeBarName();
					keptByPress = false;
				}}
			/>
		</span>
		<span class="sr-only" aria-live="polite">{`Set at ${timesOf(scale)}${hidden ? ', hidden' : ''}`}</span>
	</div>
	{#if describing}
		<div
			class="absolute top-0 left-0 z-10"
			style:transform="translate({centered(cardWidth)}px, {cardTop}px)"
			bind:clientWidth={cardWidth}
			bind:clientHeight={cardHeight}
		>
			<DescriptionCard {editor} {entity} />
		</div>
	{/if}
{/if}
