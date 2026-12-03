<script lang="ts">
	import Grid3x3Icon from '@lucide/svelte/icons/grid-3x3';
	import MinusIcon from '@lucide/svelte/icons/minus';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { MAX_MAGNIFICATION, MIN_MAGNIFICATION } from './config';
	import type { Editor } from './editor.svelte';
	import { gridActionLabel } from './grid';
	import ShortcutHint from './shortcut-hint.svelte';
	import { SHORTCUTS } from './shortcuts';
	import { timesOf } from './sizes';
	import ToolButton from './tool-button.svelte';

	let { editor }: { editor: Editor } = $props();

	const magnified = $derived(timesOf(editor.view.magnification));
</script>

<div class="bg-surface-raised absolute right-3 bottom-3 flex items-center gap-1 rounded-lg border p-1 shadow-md">
	<ToolButton
		label={gridActionLabel(editor.gridShown)}
		icon={Grid3x3Icon}
		binding={SHORTCUTS.grid}
		side="top"
		pressed={editor.gridShown}
		onclick={() => editor.toggleGrid()}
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
				<Button {...props} variant="ghost" size="sm" class="min-w-14 font-mono tabular-nums" onclick={() => editor.fitWorld()}>
					{magnified}
				</Button>
			{/snippet}
		</Tooltip.Trigger>
		<Tooltip.Content side="top" class="flex items-center gap-2">
			Fit world <ShortcutHint binding={SHORTCUTS.fit} />
		</Tooltip.Content>
	</Tooltip.Root>
	<ToolButton
		label="Zoom in"
		icon={PlusIcon}
		binding={SHORTCUTS.zoomIn}
		side="top"
		disabledReason={editor.view.magnification >= MAX_MAGNIFICATION ? 'Zoomed in fully' : undefined}
		onclick={() => editor.zoomIn()}
	/>
</div>
