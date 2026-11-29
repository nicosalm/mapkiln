<!--
	The selected name's own controls (PLAN D85), in a small bar over its label: hide it or show
	it again, set it a step smaller or larger, and let it place itself again once it was put by
	hand, or let a sea's name reach as far as it would by default. With Select in hand in Places,
	where the world is edited, while nothing else is under way.
-->
<script lang="ts">
	import AArrowDownIcon from '@lucide/svelte/icons/a-arrow-down';
	import AArrowUpIcon from '@lucide/svelte/icons/a-arrow-up';
	import EyeIcon from '@lucide/svelte/icons/eye';
	import EyeOffIcon from '@lucide/svelte/icons/eye-off';
	import PinOffIcon from '@lucide/svelte/icons/pin-off';
	import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Separator } from '#lib/components/ui/separator/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { NAME_BAR_GAP_PX } from './config';
	import type { Editor } from './editor.svelte';
	import { nextScale, percentOf } from './name-sizes';
	import ShortcutHint from './shortcut-hint.svelte';
	import { ariaShortcut, SHORTCUTS } from './shortcuts';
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

	const entity = $derived(editor.barName);
	const over = $derived(entity && editor.nameBarAt(entity));
	const hidden = $derived(entity ? editor.labelOf(entity.id)?.hidden === true : false);
	const scale = $derived(entity ? editor.nameScale(entity.id) : 1);
	const reset = $derived(entity && editor.resetOf(entity));
	const placed = $derived(entity ? editor.isPlacedByHand(entity.id) : false);
	const noun = $derived(entity ? editor.nounOfEntity(entity) : '');
	/** Kept wholly on the canvas: above the label where it has room, below it where it has not. */
	const left = $derived(
		over
			? Math.min(
					Math.max(over.x - width * HALF, NAME_BAR_GAP_PX),
					editor.viewport.widthPx - width - NAME_BAR_GAP_PX,
				)
			: 0,
	);
	const top = $derived.by(() => {
		if (!over) return 0;
		const above = over.top - NAME_BAR_GAP_PX - height;
		return above >= NAME_BAR_GAP_PX ? above : over.bottom + NAME_BAR_GAP_PX;
	});
	const resetLabel = $derived(reset === 'reach' ? 'Default reach' : 'Default placement');
</script>

{#if entity && over}
	<div
		role="toolbar"
		aria-label={`Name of the ${noun}`}
		class="bg-surface-raised absolute top-0 left-0 z-10 flex items-center gap-0.5 rounded-lg border p-1 shadow-md"
		style:transform="translate({left}px, {top}px)"
		bind:clientWidth={width}
		bind:clientHeight={height}
		data-slot="name-bar"
	>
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
			binding={SHORTCUTS.nameSmaller}
			side="top"
			disabledReason={nextScale(scale, -1) === undefined ? 'Smallest size' : undefined}
			onclick={() => editor.resizeName(entity.id, -1)}
		/>
		<!-- The size it is set at, which a click takes back to its own: the wrapper keeps the tooltip when there is nothing to take back. -->
		<Tooltip.Root>
			<Tooltip.Trigger>
				{#snippet child({ props })}
					<span {...props} class="inline-flex">
						<Button
							variant="ghost"
							size="sm"
							class="min-w-12 tabular-nums"
							aria-label={`${RESET_SIZE}, ${percentOf(scale)}`}
							aria-keyshortcuts={ariaShortcut(SHORTCUTS.nameSize)}
							disabled={scale === 1}
							onclick={() => editor.resizeName(entity.id, 0)}
						>
							{percentOf(scale)}
						</Button>
					</span>
				{/snippet}
			</Tooltip.Trigger>
			<Tooltip.Content side="top" class={scale === 1 ? 'flex-col items-start gap-1' : 'flex items-center gap-2'}>
				{#if scale === 1}
					<div class="flex items-center gap-2 font-medium">{RESET_SIZE} <ShortcutHint binding={SHORTCUTS.nameSize} /></div>
					<p class="opacity-80">{ALREADY}</p>
				{:else}
					{RESET_SIZE}
					<ShortcutHint binding={SHORTCUTS.nameSize} />
				{/if}
			</Tooltip.Content>
		</Tooltip.Root>
		<ToolButton
			label="Larger name"
			icon={AArrowUpIcon}
			binding={SHORTCUTS.nameLarger}
			side="top"
			disabledReason={nextScale(scale, 1) === undefined ? 'Largest size' : undefined}
			onclick={() => editor.resizeName(entity.id, 1)}
		/>
		{#if reset}
			<Separator orientation="vertical" class={GROUP_GAP} />
			<ToolButton
				label={resetLabel}
				icon={reset === 'reach' ? RotateCcwIcon : PinOffIcon}
				binding={SHORTCUTS.namePlacement}
				side="top"
				disabledReason={placed ? undefined : ALREADY}
				onclick={() => editor.placeByItself(entity.id)}
			/>
		{/if}
		<span class="sr-only" aria-live="polite">{`Set at ${percentOf(scale)}${hidden ? ', hidden' : ''}`}</span>
	</div>
{/if}
