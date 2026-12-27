<!--
	The selected name's own controls (PLAN D85), in a small bar over its label: rename it, change
	the color or the type of what bears it, and open its Details; then how the name looks: a step smaller or
	larger where it is not a piece's, back where it would place itself or as far as a sea's name would reach
	by default, and hidden or shown again. Last, apart
	from the rest, take it off the map (with what it names, unless the terrain made that).
	With Select in hand in Places, where the world is edited, while nothing else is under way.
	The description is written under the name, so the bar stays where it was pressed and the
	name described stays in sight.
-->
<script lang="ts">
	import AArrowDownIcon from '@lucide/svelte/icons/a-arrow-down';
	import AArrowUpIcon from '@lucide/svelte/icons/a-arrow-up';
	import EyeIcon from '@lucide/svelte/icons/eye';
	import EyeOffIcon from '@lucide/svelte/icons/eye-off';
	import PanelLeftOpenIcon from '@lucide/svelte/icons/panel-left-open';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import PinOffIcon from '@lucide/svelte/icons/pin-off';
	import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Separator } from '#lib/components/ui/separator/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { FLOAT_CARD, GROUP_GAP, UNAVAILABLE } from '#lib/styles/surfaces.js';
	import { NAME_BAR_GAP_PX } from './config';
	import type { Editor } from './editor.svelte';
	import { goesWithName, isPiece } from './names';
	import PieceClassButton from './piece-class-button.svelte';
	import PieceColorButton from './piece-color-button.svelte';
	import RealmColorButton from './realm-color-button.svelte';
	import RouteBendButton from './route-bend-button.svelte';
	import RouteClassButton from './route-class-button.svelte';
	import ShortcutHint from './shortcut-hint.svelte';
	import { ariaShortcut, SHORTCUTS } from './shortcuts';
	import { nextScale } from './sizes';
	import { timesOf } from './times';
	import ToolButton from './tool-button.svelte';
	import { centeredAcross } from './view';

	let { editor }: { editor: Editor } = $props();

	/** What a click on the size does: the name goes back to the size its style gives it. */
	const RESET_SIZE = 'Reset size';
	/** Why a control does nothing where the name is as it would be by itself. */
	const ALREADY = 'Already default';

	let width = $state(0);
	let height = $state(0);

	const entity = $derived(editor.barName);
	const over = $derived(entity && editor.nameBarAt(entity));
	const hidden = $derived(entity ? editor.labelOf(entity.id)?.hidden === true : false);
	const sized = $derived(entity !== undefined && editor.sizesName(entity.id));
	const scale = $derived(entity ? editor.nameScale(entity.id) : 1);
	const reset = $derived(entity && editor.resetOf(entity));
	const placed = $derived(entity ? editor.isPlacedByHand(entity.id) : false);
	const noun = $derived(entity ? editor.nounOfEntity(entity) : '');
	const removeLabel = $derived(entity && goesWithName(entity.type) ? `Remove ${noun}` : 'Remove name');
	/** Kept wholly on the canvas: above the label where it has room, below it where it has not. */
	const left = $derived(over ? centeredAcross(over.x, width, NAME_BAR_GAP_PX, editor.viewport) : 0);
	const top = $derived.by(() => {
		if (!over) return 0;
		const above = over.top - NAME_BAR_GAP_PX - height;
		return above >= NAME_BAR_GAP_PX ? above : over.bottom + NAME_BAR_GAP_PX;
	});
	const resetLabel = $derived(reset === 'reach' ? 'Default reach' : 'Default placement');
</script>

{#if entity && over && !editor.barsWait}
	<div
		role="toolbar"
		aria-label={`Name of the ${noun}`}
		class="{FLOAT_CARD} absolute top-0 left-0 z-10 flex items-center gap-0.5 p-1"
		style:transform="translate({left}px, {top}px)"
		bind:clientWidth={width}
		bind:clientHeight={height}
		data-slot="name-bar"
	>
		<ToolButton
			label="Rename"
			icon={PencilIcon}
			binding={SHORTCUTS.rename}
			side="top"
			onclick={() => editor.rename(entity.id)}
		/>
		{#if editor.selectedRouteId !== undefined}
			<RouteClassButton {editor} routeId={editor.selectedRouteId} />
			<RouteBendButton {editor} />
		{:else if isPiece(entity.type)}
			<PieceColorButton {editor} pieceId={entity.id} />
			<PieceClassButton {editor} pieceId={entity.id} />
		{:else if entity.type === 'polity'}
			<RealmColorButton {editor} realmId={entity.id} />
		{/if}
		<ToolButton
			label="Details"
			icon={PanelLeftOpenIcon}
			binding={SHORTCUTS.details}
			side="top"
			onclick={() => editor.openDetails(entity.id)}
		/>
		<Separator orientation="vertical" class={GROUP_GAP} />
		{#if sized}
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
						class="h-8 min-w-12 font-mono tabular-nums {UNAVAILABLE}"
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
		{/if}
		{#if reset}
			<ToolButton
				label={resetLabel}
				icon={reset === 'reach' ? RotateCcwIcon : PinOffIcon}
				binding={SHORTCUTS.barDefault}
				side="top"
				disabledReason={placed ? undefined : ALREADY}
				onclick={() => editor.placeByItself(entity.id)}
			/>
		{/if}
		<!-- Says what a click does: a shown name is hidden, a hidden one shown again. -->
		<ToolButton
			label={hidden ? 'Show name' : 'Hide name'}
			icon={hidden ? EyeIcon : EyeOffIcon}
			binding={SHORTCUTS.nameHidden}
			side="top"
			onclick={() => editor.hideName(entity.id, !hidden)}
		/>
		<Separator orientation="vertical" class={GROUP_GAP} />
		<ToolButton label={removeLabel} icon={Trash2Icon} side="top" onclick={() => editor.removeSelected()} />
		<span class="sr-only" aria-live="polite">{sized ? `Set at ${timesOf(scale)}${hidden ? ', hidden' : ''}` : hidden ? 'Hidden' : 'Shown'}</span>
	</div>
{/if}
