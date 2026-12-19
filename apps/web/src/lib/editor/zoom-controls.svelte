<script lang="ts">
	import Grid3x3Icon from '@lucide/svelte/icons/grid-3x3';
	import GripIcon from '@lucide/svelte/icons/grip';
	import KeyboardIcon from '@lucide/svelte/icons/keyboard';
	import MinusIcon from '@lucide/svelte/icons/minus';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Separator } from '#lib/components/ui/separator/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { FLOAT_CARD } from '#lib/styles/surfaces.js';
	import { MIN_MAGNIFICATION } from './config';
	import type { Editor } from './editor.svelte';
	import { gridActionLabel } from './grid';
	import { KEYS_LABEL } from './key-list';
	import ShortcutHint from './shortcut-hint.svelte';
	import { SHORTCUTS } from './shortcuts';
	import { timesOf } from './sizes';
	import ToolButton from './tool-button.svelte';
	import { mostMagnification } from './view';

	let {
		editor,
		onkeys,
	}: {
		editor: Editor;
		/** Opens the list of the editor's keys. */
		onkeys: () => void;
	} = $props();

	const FIT_WORLD = 'Fit world';
	/** A divider between the card's groups of controls, as tall as a control's icon. */
	const GROUP_GAP = 'mx-0.5 data-vertical:h-5 data-vertical:self-center';
	const magnified = $derived(timesOf(editor.view.magnification));
</script>

<div class="{FLOAT_CARD} absolute right-3 bottom-3 flex items-center gap-1 p-1">
	<ToolButton
		label={gridActionLabel(editor.gridMode)}
		icon={editor.gridMode === 'dots' ? GripIcon : Grid3x3Icon}
		binding={SHORTCUTS.grid}
		side="top"
		pressed={editor.gridMode !== 'off'}
		onclick={() => editor.cycleGrid()}
	/>
	<ToolButton
		label="Zoom out"
		icon={MinusIcon}
		binding={SHORTCUTS.zoomOut}
		side="top"
		disabledReason={editor.view.magnification <= MIN_MAGNIFICATION ? 'Zoomed out fully' : undefined}
		onclick={() => editor.zoomOut()}
	/>
	<Tooltip.Root>
		<Tooltip.Trigger>
			{#snippet child({ props })}
				<!-- Named for what it shows and then for what it does, which its tooltip says to the eye. -->
				<Button
					{...props}
					variant="ghost"
					size="sm"
					class="min-w-14 font-mono tabular-nums"
					aria-label={`${magnified}, ${FIT_WORLD}`}
					onclick={() => editor.fitWorld()}
				>
					{magnified}
				</Button>
			{/snippet}
		</Tooltip.Trigger>
		<Tooltip.Content side="top" class="flex items-center gap-2">
			{FIT_WORLD} <ShortcutHint binding={SHORTCUTS.fit} />
		</Tooltip.Content>
	</Tooltip.Root>
	<ToolButton
		label="Zoom in"
		icon={PlusIcon}
		binding={SHORTCUTS.zoomIn}
		side="top"
		disabledReason={editor.view.magnification >= mostMagnification(editor.bounds, editor.viewport) ? 'Zoomed in fully' : undefined}
		onclick={() => editor.zoomIn()}
	/>
	<Separator orientation="vertical" class={GROUP_GAP} />
	<ToolButton label={KEYS_LABEL} icon={KeyboardIcon} binding={SHORTCUTS.keys} side="top" onclick={onkeys} />
</div>
